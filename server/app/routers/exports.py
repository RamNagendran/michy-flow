from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.permissions import CompanyPermission
from app.core.db import get_db
from app.core.errors import ForbiddenError, NotFoundError
from app.core.rate_limit import limiter
from app.models import Company, User
from app.services import audit_service
from app.services.access_service import permissions_in

router = APIRouter(prefix="/exports", tags=["exports"])


class ExportInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    rows: int = Field(ge=1, le=2_000_000)
    filters: str = Field("", max_length=1000)
    # Empty for pages about the whole organisation (audit trail, settings).
    company_id: int | None = Field(None, gt=0)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("60/minute")
async def record_export(
    request: Request,
    data: ExportInput,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Called just before a page is saved as Excel: checks the person may export (in-charges
    may not) and writes the export to the audit trail."""
    if data.company_id is None:
        if not user.global_role:
            raise ForbiddenError("Not allowed")
    else:
        company = await db.get(Company, data.company_id)
        perms = permissions_in(user, company) if company else frozenset()
        if not perms:
            raise NotFoundError("Company not found")
        if CompanyPermission.VIEW_ALL_ENTRIES not in perms:
            raise ForbiddenError("Not allowed")
    audit_service.record(
        db,
        account_id=user.account_id,
        actor=user,
        action="exported",
        entity_type="export",
        company_id=data.company_id,
        details={"name": data.name, "rows": data.rows, "filters": data.filters},
        request=request,
    )
    await db.commit()
