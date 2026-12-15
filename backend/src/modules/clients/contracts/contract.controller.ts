import { Controller, Get, Query, Res } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentActor,
  RequireAnyPermission,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { sendXlsx, XLSX_MIME } from '../../../common/xlsx.js';
import {
  ContractCountsQueryDto,
  ListContractsQueryDto,
} from './contract.dto.js';
import { ContractListService } from './contract.service.js';
import { CONTRACT_TEMPLATE_NAME } from './contract-file.constants.js';
import {
  CLIENT_BOOK_TEMPLATE_NAME,
  clientBookTemplate,
} from './client-book-template.util.js';

/**
 * Decided 03/12/2026: the client list as the insurer's client file; on screen grouped by policy owner
 * (04/12/2026), in the download a policy per row. Registered
 * before the controller of `clients/:id`, so these paths win.
 */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('clients/contracts')
export class ContractListController {
  constructor(private readonly contracts: ContractListService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách hợp đồng trong phạm vi, gom theo bên mua',
    description:
      'Mỗi mục là một bên mua (xếp theo tên, phân trang theo bên mua): thông tin bên mua một lần, `policyCount` là số hợp đồng bên mua sở hữu trong danh sách, `policies` là các hợp đồng đó. Tìm theo tên, số HĐBH hoặc mã khách: ra bên mua có hợp đồng khớp, kèm mọi hợp đồng của họ. Các cột theo file "Danh sách hợp đồng còn hiệu lực cá nhân". Liên hệ của khách bị che trừ khách mình phụ trách (PDP-3).',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListContractsQueryDto) {
    return this.contracts.list(actor, query);
  }

  @Get('counts')
  @ApiOperation({
    summary: 'Số bên mua của từng tab trên danh sách hợp đồng (SIG-1)',
    description:
      '`all` và từng tab `due`, `debt`, `maturity`, `birthday`, `lapsed`, trong cùng phạm vi và đại lý với danh sách.',
  })
  counts(@CurrentActor() actor: Actor, @Query() query: ContractCountsQueryDto) {
    return this.contracts.counts(actor, query);
  }

  @Get('export.xlsx')
  @RequirePermissions(Permission.ExportsData)
  @ApiOperation({
    summary: 'Tải danh sách hợp đồng theo bộ lọc (đúng mẫu file khách hàng)',
    description:
      'Tối đa 20.000 hợp đồng (`export_too_large`). Ghi kiểm toán EXPORT.',
  })
  @ApiProduces(XLSX_MIME)
  async export(
    @CurrentActor() actor: Actor,
    @Query() query: ListContractsQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.contracts.export(actor, query);
    sendXlsx(res, file.fileName, file.content);
  }

  @Get('template.xlsx')
  @RequireAnyPermission(Permission.ImportsUpload, Permission.LeadsImport)
  @ApiOperation({ summary: 'File mẫu danh sách hợp đồng để nhập (IMP-11)' })
  @ApiProduces(XLSX_MIME)
  async template(@Res() res: Response): Promise<void> {
    sendXlsx(res, CONTRACT_TEMPLATE_NAME, await this.contracts.template());
  }

  @Get('book-template.xlsx')
  @RequirePermissions(Permission.ImportsUpload)
  @ApiOperation({
    summary:
      'File mẫu nhập tất cả thông tin khách hàng: Khách hàng, Sản phẩm, Loại sản phẩm (IMP-11)',
  })
  @ApiProduces(XLSX_MIME)
  async bookTemplate(@Res() res: Response): Promise<void> {
    sendXlsx(
      res,
      CLIENT_BOOK_TEMPLATE_NAME,
      await clientBookTemplate(await this.contracts.template()),
    );
  }
}
