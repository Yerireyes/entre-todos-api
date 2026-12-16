import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  catalogTaskSchema,
  createTaskSchema,
  familyCatalogSchema,
  idSchema,
  updateTaskSchema,
  type CatalogTask,
  type CreateTaskBody,
  type FamilyCatalog,
  type UpdateTaskBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { CatalogService } from '../application/catalog.service.js';

const CAN_MANAGE =
  'un admin, o un adulto si la familia tiene activado `settings.adultsCanManageCatalog`';

/** Catálogo de tareas de una familia: su copia del catálogo base, más sus tareas propias. */
@ApiTags('catalog')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
@Controller('families/:familyId')
export class FamilyCatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('catalog')
  @ApiOperation({
    summary: 'Ver el catálogo de la familia',
    description:
      'Categorías y tareas, para cualquier miembro. Las tareas desactivadas solo aparecen para ' +
      `quien puede editar el catálogo (${CAN_MANAGE}), y \`canManage\` dice si es el caso.`,
  })
  @ApiOkResponse({ standardSchema: familyCatalogSchema })
  get(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<FamilyCatalog> {
    return this.catalog.get(auth.userId, familyId);
  }

  @Post('tasks')
  @ApiOperation({
    summary: 'Crear una tarea propia',
    description: `Solo para ${CAN_MANAGE}. El nombre no se repite en la familia (sin distinguir mayúsculas).`,
  })
  @ApiCreatedResponse({ standardSchema: catalogTaskSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(409, '`task_name_taken`: ya hay una tarea con ese nombre')
  @ApiErrorResponse(422, '`category_not_found`: la categoría no es de esta familia')
  createTask(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createTaskSchema }) body: CreateTaskBody,
  ): Promise<CatalogTask> {
    return this.catalog.createTask(auth.userId, familyId, body);
  }

  @Patch('tasks/:taskId')
  @ApiOperation({
    summary: 'Editar una tarea',
    description:
      `Solo para ${CAN_MANAGE}. Solo cambia lo que se envía. Las tareas no se borran: ` +
      '`active: false` la retira del catálogo y `active: true` la recupera. Cambiar los puntos ' +
      'no altera los registros ya hechos, que guardan los de su momento.',
  })
  @ApiOkResponse({ standardSchema: catalogTaskSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o `task_not_found`',
  )
  @ApiErrorResponse(409, '`task_name_taken`: ya hay otra tarea con ese nombre')
  @ApiErrorResponse(422, '`category_not_found`: la categoría no es de esta familia')
  updateTask(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('taskId', { schema: idSchema }) taskId: string,
    @Body({ schema: updateTaskSchema }) body: UpdateTaskBody,
  ): Promise<CatalogTask> {
    return this.catalog.updateTask(auth.userId, familyId, taskId, body);
  }
}
