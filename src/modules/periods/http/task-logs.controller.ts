import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createTaskLogSchema,
  idSchema,
  listTaskLogsQuerySchema,
  reviewTaskLogSchema,
  taskLogPageSchema,
  taskLogSchema,
  type CreateTaskLogBody,
  type ListTaskLogsQuery,
  type ReviewTaskLogBody,
  type TaskLog,
  type TaskLogPage,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { TaskLogsService } from '../application/task-logs.service.js';

/** Tareas hechas por los miembros de una familia: registrarlas, verlas y revisarlas. */
@ApiTags('task-logs')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId/task-logs')
export class TaskLogsController {
  constructor(private readonly logs: TaskLogsService) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una tarea hecha',
    description:
      'Cualquier miembro registra lo suyo; un adulto o admin, también lo de otro miembro ' +
      '(`doneByMemberId`). Los puntos se copian de la tarea y no cambian aunque luego se edite. ' +
      'Si lo registra un niño y la familia tiene `settings.childLogsRequireApproval`, queda ' +
      '`pending` hasta que lo revise un adulto. Solo se aceptan fechas del periodo en curso.',
  })
  @ApiCreatedResponse({ standardSchema: taskLogSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_log_for_member`: un niño solo registra sus propias tareas')
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro), `member_not_found` (quien ' +
      'la hizo no es un miembro activo) o `task_not_found`',
  )
  @ApiErrorResponse(409, '`task_inactive`: la tarea está desactivada en el catálogo')
  @ApiErrorResponse(422, '`log_outside_period`: la fecha no es del periodo en curso')
  create(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createTaskLogSchema }) body: CreateTaskLogBody,
  ): Promise<TaskLog> {
    return this.logs.create(auth.userId, familyId, body);
  }

  @Get()
  @ApiOperation({
    summary: 'Historial de registros',
    description:
      'Del más reciente al más antiguo, paginado por cursor: para la página siguiente se envía ' +
      'el `nextCursor` recibido. `status=pending` da lo que falta revisar.',
  })
  @ApiOkResponse({ standardSchema: taskLogPageSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Query({ schema: listTaskLogsQuerySchema }) query: ListTaskLogsQuery,
  ): Promise<TaskLogPage> {
    return this.logs.list(auth.userId, familyId, query);
  }

  @Post(':logId/review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Aprobar o rechazar un registro pendiente',
    description:
      'Para adultos y admins, y nunca sobre sus propios registros. Una aprobación posterior al ' +
      'cierre del periodo no cambia su resultado: conviene revisar antes de que termine.',
  })
  @ApiOkResponse({ standardSchema: taskLogSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_review_task_log`: no puedes revisar este registro')
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o `task_log_not_found`',
  )
  @ApiErrorResponse(409, '`task_log_already_reviewed`: ya se aprobó o rechazó')
  review(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('logId', { schema: idSchema }) logId: string,
    @Body({ schema: reviewTaskLogSchema }) body: ReviewTaskLogBody,
  ): Promise<TaskLog> {
    return this.logs.review(auth.userId, familyId, logId, body);
  }
}
