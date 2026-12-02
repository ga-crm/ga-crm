import { getMetadataStorage } from 'class-validator';
import { CreateAgentDto } from '../../../agents/editing/agent-editing.dto.js';
import { CampaignFieldsDto } from '../../../campaigns/management/campaign.dto.js';
import {
  PolicyFieldsDto,
  ProductLineDto,
} from '../../../clients/policies/policy.dto.js';
import { ClientFieldsDto } from '../../../clients/profile/client.dto.js';
import { CreateLeadDto } from '../../../leads/pipeline/lead.dto.js';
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
