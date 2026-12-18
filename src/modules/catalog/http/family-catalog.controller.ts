import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  catalogCategorySchema,
  catalogTaskSchema,
  categoryListSchema,
  createCategorySchema,
  createTaskSchema,
  familyCatalogSchema,
  idSchema,
  reorderCategoriesSchema,
  updateCategorySchema,
  updateTaskSchema,
  type CatalogCategory,
  type CatalogTask,
  type CategoryList,
  type CreateCategoryBody,
  type CreateTaskBody,
  type FamilyCatalog,
  type ReorderCategoriesBody,
  type UpdateCategoryBody,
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

/**
 * Catálogo de tareas de una familia: su copia del catálogo base, más sus tareas y categorías
 * propias.
 */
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

  @Post('categories')
  @ApiOperation({
    summary: 'Crear una categoría',
    description:
      `Solo para ${CAN_MANAGE}. Se añade al final de la lista. El nombre no se repite en la ` +
      'familia (sin distinguir mayúsculas).',
  })
  @ApiCreatedResponse({ standardSchema: catalogCategorySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(409, '`category_name_taken`: ya hay una categoría con ese nombre')
  createCategory(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createCategorySchema }) body: CreateCategoryBody,
  ): Promise<CatalogCategory> {
    return this.catalog.createCategory(auth.userId, familyId, body);
  }

  @Put('categories/order')
  @ApiOperation({
    summary: 'Ordenar las categorías',
    description:
      `Solo para ${CAN_MANAGE}. Se envían todas las categorías de la familia en el nuevo orden. ` +
      'Si falta o sobra alguna (otra persona creó o quitó una mientras tanto), se rechaza sin ' +
      'cambiar nada: hay que recargar el catálogo.',
  })
  @ApiOkResponse({ standardSchema: categoryListSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(
    409,
    '`category_order_outdated`: la lista no tiene exactamente las categorías actuales',
  )
  reorderCategories(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: reorderCategoriesSchema }) body: ReorderCategoriesBody,
  ): Promise<CategoryList> {
    return this.catalog.reorderCategories(auth.userId, familyId, body);
  }

  @Patch('categories/:categoryId')
  @ApiOperation({
    summary: 'Renombrar una categoría o cambiar su icono',
    description: `Solo para ${CAN_MANAGE}. Solo cambia lo que se envía; \`icon: null\` lo quita.`,
  })
  @ApiOkResponse({ standardSchema: catalogCategorySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(409, '`category_name_taken`: ya hay otra categoría con ese nombre')
  @ApiErrorResponse(422, '`category_not_found`: la categoría no es de esta familia')
  updateCategory(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('categoryId', { schema: idSchema }) categoryId: string,
    @Body({ schema: updateCategorySchema }) body: UpdateCategoryBody,
  ): Promise<CatalogCategory> {
    return this.catalog.updateCategory(auth.userId, familyId, categoryId, body);
  }

  @Delete('categories/:categoryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Quitar una categoría',
    description:
      `Solo para ${CAN_MANAGE}. Solo si ninguna tarea la usa, tampoco las desactivadas: antes ` +
      'hay que moverlas a otra categoría (o dejarlas sin categoría).',
  })
  @ApiNoContentResponse()
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_manage_catalog`: no puedes editar el catálogo')
  @ApiErrorResponse(409, '`category_has_tasks`: la categoría todavía tiene tareas')
  @ApiErrorResponse(422, '`category_not_found`: la categoría no es de esta familia')
  removeCategory(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('categoryId', { schema: idSchema }) categoryId: string,
  ): Promise<void> {
    return this.catalog.removeCategory(auth.userId, familyId, categoryId);
  }
}
