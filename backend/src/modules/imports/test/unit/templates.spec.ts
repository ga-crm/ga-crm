import { getMetadataStorage } from 'class-validator';
import ExcelJS from 'exceljs';
import { CreateAgentDto } from '../../../agents/editing/agent-editing.dto.js';
import { CampaignFieldsDto } from '../../../campaigns/management/campaign.dto.js';
import {
  PolicyFieldsDto,
  ProductLineDto,
} from '../../../clients/policies/policy.dto.js';
import { ClientFieldsDto } from '../../../clients/profile/client.dto.js';
import { LEAD_FILE_HEADERS } from '../../../leads/export/lead-file.constants.js';
import { CreateLeadDto } from '../../../leads/pipeline/lead-create.dto.js';
import { UpdateLeadDto } from '../../../leads/pipeline/lead.dto.js';
import { normalizeHeader } from '../../parsing/cells.rules.js';
import { buildTemplate } from '../../shared/import-workbook.util.js';
import { AGENTS_SHEET } from '../../templates/agent-sheet.data.js';
import {
  SUCCESS_SCOPES,
  TEMPLATES_BY_KIND,
} from '../../templates/import-sheets.data.js';
import { LEADS_SHEET } from '../../templates/lead-sheet.data.js';
import type { SheetTemplate } from '../../templates/sheet-template.types.js';
import {
  CLIENTS_SHEET,
  POLICIES_SHEET,
  PRODUCTS_SHEET,
} from '../../templates/success-sheets.data.js';

const dtoMaxLength = (
  target: new (...args: never[]) => object,
  property: string,
): unknown =>
  getMetadataStorage()
    .getTargetValidationMetadatas(target, '', true, false)
    .find((item) => item.propertyName === property && item.name === 'maxLength')
    ?.constraints[0];

const columnMaxLength = (sheet: SheetTemplate, field: string) =>
  sheet.columns.find((column) => column.field === field)?.maxLength;

describe('Success scopes (decided 30/11/2026)', () => {
  it('no two screens import the same sheet, and together they cover every Success sheet', () => {
    const all = Object.values(SUCCESS_SCOPES).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(
      TEMPLATES_BY_KIND.SUCCESS.map((sheet) => sheet.name).sort(),
    );
    expect(SUCCESS_SCOPES.AGENTS).toEqual(['01_Agents']);
    expect(SUCCESS_SCOPES.ACTIVITIES).toEqual(['07_Activities']);
  });
});

describe('template limits', () => {
  // A value the manual form refuses must not come in through a file either
  it.each([
    {
      sheet: LEADS_SHEET,
      field: 'fullName',
      dto: CreateLeadDto,
      property: 'fullName',
    },
    {
      sheet: LEADS_SHEET,
      field: 'email',
      dto: CreateLeadDto,
      property: 'email',
    },
    {
      sheet: LEADS_SHEET,
      field: 'gender',
      dto: CreateLeadDto,
      property: 'gender',
    },
    {
      sheet: LEADS_SHEET,
      field: 'campaignName',
      dto: CampaignFieldsDto,
      property: 'name',
    },
    {
      sheet: CLIENTS_SHEET,
      field: 'name',
      dto: ClientFieldsDto,
      property: 'name',
    },
    {
      sheet: POLICIES_SHEET,
      field: 'status',
      dto: PolicyFieldsDto,
      property: 'status',
    },
    {
      sheet: POLICIES_SHEET,
      field: 'insuredName',
      dto: PolicyFieldsDto,
      property: 'insuredName',
    },
    {
      sheet: PRODUCTS_SHEET,
      field: 'status',
      dto: ProductLineDto,
      property: 'status',
    },
    {
      sheet: AGENTS_SHEET,
      field: 'phone',
      dto: CreateAgentDto,
      property: 'phone',
    },
    {
      sheet: AGENTS_SHEET,
      field: 'gender',
      dto: CreateAgentDto,
      property: 'gender',
    },
    {
      sheet: AGENTS_SHEET,
      field: 'officeCode',
      dto: CreateAgentDto,
      property: 'officeCode',
    },
  ])(
    '$sheet.name $field matches the manual form',
    ({ sheet, field, dto, property }) => {
      const limit = dtoMaxLength(dto, property);
      expect(limit).toEqual(expect.any(Number));
      expect(columnMaxLength(sheet, field)).toBe(limit);
    },
  );
});

describe("The customer's lead file (decided 03/12/2026)", () => {
  const offered = LEADS_SHEET.columns.filter((column) => !column.uploadOnly);

  it('the template offers exactly its 11 headers, in its order, the same the export writes', () => {
    expect(offered.map((column) => column.header)).toEqual([
      ...LEAD_FILE_HEADERS,
    ]);
    // The columns of the older layout stay readable, after them
    expect(LEADS_SHEET.columns.slice(0, offered.length)).toEqual(offered);
    for (const example of LEADS_SHEET.examples)
      expect(example).toHaveLength(LEAD_FILE_HEADERS.length);
  });

  it('the downloaded template is that one sheet of 11 columns, headed on row 1', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      (await buildTemplate('LEADS')) as unknown as ArrayBuffer,
    );
    const sheet = workbook.getWorksheet(LEADS_SHEET.name)!;
    const header = LEAD_FILE_HEADERS.map(
      (_, index) => sheet.getRow(1).getCell(index + 1).value,
    );
    expect(header).toEqual([...LEAD_FILE_HEADERS]);
    expect(
      sheet.getRow(1).getCell(LEAD_FILE_HEADERS.length + 1).value,
    ).toBeNull();
  });

  it('reads "Tên FC" as the agent and "KHU VỰC KHÁCH HÀNG" as the province, on one line or two', () => {
    const fieldOf = (header: string) =>
      LEADS_SHEET.columns.find((column) =>
        [column.header, ...(column.aliases ?? [])]
          .map(normalizeHeader)
          .includes(normalizeHeader(header)),
      )?.field;
    expect(fieldOf('Tên FC')).toBe('agentValue');
    expect(fieldOf('TÊN TVV')).toBe('agentValue');
    expect(fieldOf('KHU VỰC KHÁCH HÀNG')).toBe('province');
    expect(fieldOf('KHU VỰC\nKHÁCH HÀNG')).toBe('province');
    expect(fieldOf('TỈNH/TP')).toBe('province');
    expect(fieldOf('Tình Trạng TVV')).toBe('interest');
  });

  it.each(['phoneSource', 'description'] as const)(
    '%s takes no more in a file than on the lead form',
    (field) => {
      expect(columnMaxLength(LEADS_SHEET, field)).toBe(
        dtoMaxLength(UpdateLeadDto, field),
      );
    },
  );
});
