import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ListPlus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { hasRole } from "../auth/access";
import { useMe } from "../auth/useMe";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Container,
  EmptyState,
  FilterBand,
  Input,
  Notice,
  PageHeader,
  Spinner,
  Switch,
  TabBar,
} from "../components/ui";
import { t } from "../i18n";
import { api, errorMessage } from "../lib/api";
import { keys, queries } from "../lib/queries";
import { toast } from "../lib/toast";
import { useUrlState } from "../lib/useUrlState";
import { LEAD_OPTION_KINDS } from "../lib/types";
import { BulkOptionsDialog } from "../components/BulkOptionsDialog";
import { DataTable } from "../components/DataTable";
import type { DataColumns } from "../components/DataTable";
import { IconPicker } from "../components/OptionIcon";
import type { LeadOption, LeadOptionKind } from "../lib/types";

type Patch = Partial<
  Pick<LeadOption, "label" | "isOpportunity" | "isFinal" | "active" | "icon">
>;

/** The toast that says what a change did (UI rules: name the thing, never a bare "saved"). */
function announce(option: LeadOption, patch: Patch) {
  if (patch.label !== undefined)
    toast.success(t("toast.optionRenamed", { label: patch.label }));
  else if (patch.active === false)
    toast.info(
      t("toast.optionHidden", { label: option.label }),
      t("toast.optionHiddenDetail"),
    );
  else if (patch.active === true)
    toast.success(t("toast.optionShown", { label: option.label }));
  else if (patch.icon !== undefined)
    toast.success(t(patch.icon ? "toast.optionIconSet" : "toast.optionIconRemoved", { label: option.label }));
  else toast.success(t("toast.optionFlagged", { label: option.label }));
}

/** OPT-3: the label is edited in place and saved when the field is left or Enter is pressed. */
function LabelInput({
  option,
  disabled,
  onSave,
}: {
  option: LeadOption;
  disabled: boolean;
  onSave: (label: string) => void;
}) {
  const [value, setValue] = useState(option.label);
  const commit = () => {
    const next = value.trim();
    if (!next || next === option.label) setValue(option.label);
    else onSave(next);
  };
  return (
    <Input
      aria-label={t("catalog.renameLabel", { label: option.label })}
      placeholder={t("placeholder.optionLabel")}
      value={value}
      maxLength={60}
      disabled={disabled}
      onChange={(event) => setValue(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setValue(option.label);
      }}
    />
  );
}

/**
 * Section 16.8: Danh mục. GAD edits (PERM-3); Admin sees it read-only. Decided 29/11/2026: lead
 * sources have their own screen in the sidebar ("Nguồn gốc lead", `only="source"`), where the
 * director adds them; everyone else picks them from the list in lead forms.
 */
export function CatalogPage({ only }: { only?: LeadOptionKind } = {}) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const url = useUrlState();
  // Section 4.3: lead lists are for GAD (edit) and Admin (read). Products are the platform's (TENANT-5)
  const tabs = only ? [only] : LEAD_OPTION_KINDS.filter((item) => item !== "source");
  const tab = url.oneOf("kind", tabs) || tabs[0];
  const kind = tab as LeadOptionKind;
  // Decided 10/12/2026 (owner): Admin keeps the lost reasons with the GA director
  const canEdit = hasRole(me, "GAD") || (kind === "lost_reason" && hasRole(me, "ADMIN"));
  const [newLabel, setNewLabel] = useState("");
  const [deleting, setDeleting] = useState<LeadOption | null>(null);

  const catalogue = useQuery(queries.leadOptions());
  const rows = (catalogue.data?.items ?? []).filter(
    (item) => item.kind === kind,
  );
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: keys.leadOptions });

  const add = useMutation({
    mutationFn: (label: string) =>
      api.post<LeadOption>("/lead-options", { kind, label }),
    onSuccess: async (option) => {
      await refresh();
      setNewLabel("");
      toast.success(t("toast.optionAdded", { label: option.label }));
    },
  });
  const update = useMutation({
    mutationFn: ({ option, patch }: { option: LeadOption; patch: Patch }) =>
      api.patch<LeadOption>(`/lead-options/${option.id}`, patch),
    onSuccess: (_, { option, patch }) => announce(option, patch),
    onError: (error) =>
      toast.error(t("toast.optionFailed"), errorMessage(error)),
    // A rename that failed must show the stored label again
    onSettled: () => refresh(),
  });
  const remove = useMutation({
    mutationFn: (option: LeadOption) =>
      api.delete(`/lead-options/${option.id}`),
    onSuccess: async (_, option) => {
      await refresh();
      setDeleting(null);
      toast.success(t("toast.optionDeleted", { label: option.label }));
    },
  });

  /** Swaps places with the neighbour, so the GA's order shows in every picker (OPT-3). */
  const reorder = useMutation({
    mutationFn: async ({
      option,
      other,
    }: {
      option: LeadOption;
      other: LeadOption;
    }) => {
      // Equal positions (older data) still end up in the requested order
      const [to, from] =
        option.sortOrder === other.sortOrder
          ? [
              other.sortOrder +
                (rows.indexOf(other) < rows.indexOf(option) ? -1 : 1),
              option.sortOrder,
            ]
          : [other.sortOrder, option.sortOrder];
      await api.patch(`/lead-options/${option.id}`, {
        sortOrder: Math.max(0, to),
      });
      await api.patch(`/lead-options/${other.id}`, { sortOrder: from });
    },
    onSuccess: (_, { option }) =>
      toast.info(t("toast.optionMoved", { label: option.label })),
    onError: (error) =>
      toast.error(t("toast.optionFailed"), errorMessage(error)),
    onSettled: () => refresh(),
  });
  const move = (index: number, step: -1 | 1) => {
    const other = rows[index + step];
    if (other) reorder.mutate({ option: rows[index], other });
  };

  const interest = kind === "interest";
  const busy = update.isPending || reorder.isPending;
  const shown = rows.filter((option) => option.active).length;
  /** A flag of the value, switched on or off at once (OPT-3). */
  const flag = (option: LeadOption, field: "active" | "isOpportunity" | "isFinal", label: string) => (
    <Switch
      aria-label={`${label}: ${option.label}`}
      checked={option[field]}
      disabled={!canEdit || busy}
      onChange={(checked) => update.mutate({ option, patch: { [field]: checked } })}
    />
  );

  const columns: DataColumns<LeadOption> = [
    {
      key: "position",
      title: "#",
      width: 56,
      align: "center",
      className: "tabular-nums text-ink-meta",
      render: (_value, _option, index) => index + 1,
    },
    {
      key: "label",
      title: t("catalog.label"),
      width: 380,
      // Decided 30/11/2026: the icon sits in front of the name it goes with
      render: (_value, option) => (
        <div className="flex items-center gap-2">
          <IconPicker
            value={option.icon}
            label={option.label}
            disabled={!canEdit || busy}
            onPick={(icon) => update.mutate({ option, patch: { icon } })}
          />
          <div className="min-w-0 flex-1">
            <LabelInput
              key={option.label}
              option={option}
              disabled={!canEdit}
              onSave={(label) => update.mutate({ option, patch: { label } })}
            />
          </div>
          {option.builtIn && <Badge tone="muted">{t("catalog.builtIn")}</Badge>}
        </div>
      ),
    },
    {
      key: "active",
      title: t("catalog.active"),
      width: 190,
      render: (_value, option) => (
        <span className="flex items-center gap-2">
          {flag(option, "active", t("catalog.active"))}
          <span className={option.active ? "text-ink-body" : "text-ink-meta"}>{t(option.active ? "catalog.shown" : "catalog.hidden")}</span>
        </span>
      ),
    },
    ...(interest
      ? ([
          { key: "opportunity", title: t("catalog.opportunity"), width: 150, align: "center", render: (_value, option) => flag(option, "isOpportunity", t("catalog.opportunity")) },
          { key: "final", title: t("catalog.final"), width: 170, align: "center", render: (_value, option) => flag(option, "isFinal", t("catalog.final")) },
        ] satisfies DataColumns<LeadOption>)
      : []),
    {
      key: "order",
      title: t("catalog.order"),
      width: 110,
      align: "center",
      render: (_value, option, index) => (
        <span className="flex justify-center gap-1">
          <Button
            variant="ghost"
            aria-label={t("catalog.moveUp", { label: option.label })}
            title={t("catalog.moveUp", { label: option.label })}
            disabled={!canEdit || busy || index === 0}
            onClick={() => move(index, -1)}
          >
            <ArrowUp size={16} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            aria-label={t("catalog.moveDown", { label: option.label })}
            title={t("catalog.moveDown", { label: option.label })}
            disabled={!canEdit || busy || index === rows.length - 1}
            onClick={() => move(index, 1)}
          >
            <ArrowDown size={16} aria-hidden />
          </Button>
        </span>
      ),
    },
    {
      key: "actions",
      title: t("common.actions"),
      width: 100,
      align: "center",
      fixed: "right",
      render: (_value, option) =>
        // OPT-5: only values the GA added can go; the API also refuses values in use
        canEdit && !option.builtIn ? (
          <Button variant="ghost" aria-label={t("catalog.deleteOne", { label: option.label })} title={t("catalog.deleteOne", { label: option.label })} onClick={() => setDeleting(option)}>
            <Trash2 size={16} aria-hidden />
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title={t(only ? "leadSources.title" : "catalog.title")}
        subtitle={t(only ? "leadSources.subtitle" : "catalog.subtitle")}
        action={
          // Open question D: a whole list at once
          canEdit && (
            <Button variant="secondary" onClick={() => url.set({ bulk: "1" }, { push: true })}>
              <ListPlus size={16} aria-hidden />
              {t("catalog.addMany")}
            </Button>
          )
        }
      />
      <Container className={only ? "hidden" : "flex-none"}>
        <TabBar
          label={t("catalog.title")}
          value={tab}
          onValueChange={(value) => {
            setNewLabel("");
            add.reset();
            url.set({ kind: value === tabs[0] ? null : value });
          }}
          items={tabs.map((item) => ({ value: item, label: t(`catalog.kind.${item}`) }))}
        />
      </Container>
      {/* Decided 30/11/2026: adding sits in the band above the list, the count on its right */}
      <FilterBand className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {canEdit ? (
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (newLabel.trim()) add.mutate(newLabel.trim());
            }}
          >
            <Input
              className="sm:w-80"
              aria-label={t(only ? "catalog.newSource" : "catalog.newLabel")}
              placeholder={t(only ? "catalog.newSource" : "catalog.newLabel")}
              value={newLabel}
              maxLength={60}
              onChange={(event) => {
                setNewLabel(event.target.value);
                if (add.isError) add.reset();
              }}
              aria-invalid={add.isError}
            />
            <Button type="submit" disabled={add.isPending || !newLabel.trim()}>
              <Plus size={16} aria-hidden />
              {t("catalog.add")}
            </Button>
            {/* On the same line, so the band keeps its height when the API refuses a value */}
            <p role={add.isError ? "alert" : undefined} className="text-caption text-alert">
              {add.isError ? errorMessage(add.error) : ""}
            </p>
          </form>
        ) : (
          <Notice>{t("catalog.readOnly")}</Notice>
        )}
        {catalogue.data && (
          <p className="text-caption whitespace-nowrap text-ink-meta tabular-nums sm:ml-auto">{t("catalog.count", { count: rows.length, shown })}</p>
        )}
      </FilterBand>
      {!only && (
        <Container className="flex-none pb-3">
          <p className="text-caption text-ink-meta">{t(`catalog.help.${kind}`)}</p>
        </Container>
      )}

      <Card>
        {catalogue.isPending && <Spinner />}
        {catalogue.isError && <Alert className="m-4">{errorMessage(catalogue.error)}</Alert>}
        {catalogue.data && rows.length === 0 && <EmptyState>{t(kind === "source" ? "catalog.empty" : "catalog.emptyList")}</EmptyState>}
        {rows.length > 0 && (
          <DataTable<LeadOption>
            rows={rows}
            rowKey="id"
            minWidth={columns.reduce((sum, column) => sum + Number(column.width ?? 0), 0)}
            rowClassName={(option) => (option.active ? "" : "is-muted")}
            columns={columns}
          />
        )}
      </Card>

      <ConfirmDialog
        message={deleting ? t("catalog.confirmDelete", { label: deleting.label }) : null}
        danger
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onClose={() => {
          setDeleting(null);
          remove.reset();
        }}
      />
      {canEdit && (
        <BulkOptionsDialog
          kind={kind}
          existing={rows.map((option) => option.label)}
          open={url.get("bulk") === "1"}
          onClose={() => url.set({ bulk: null })}
        />
      )}
    </>
  );
}

/** Decided 29/11/2026: the lead sources on their own screen, where only the GA director adds them. */
export function LeadSourcesPage() {
  return <CatalogPage only="source" />;
}
