from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_analytics_service, get_dashboard_service
from app.schemas.api import ApiSuccess
from app.schemas.dashboard import DashboardQuery, DashboardSummary, StudyAnalytics
from app.services.analytics import AnalyticsService
from app.services.dashboard import DashboardService

router = APIRouter(prefix="/dashboards", tags=["dashboard"])


@router.get("/summary", response_model=ApiSuccess[DashboardSummary])
async def get_dashboard(
    query: Annotated[DashboardQuery, Query()],
    service: Annotated[DashboardService, Depends(get_dashboard_service)],
) -> ApiSuccess[DashboardSummary]:
    return ApiSuccess(ok=True, data=await service.summary(query.time_zone))


@router.get("/analytics", response_model=ApiSuccess[StudyAnalytics])
async def get_analytics(
    query: Annotated[DashboardQuery, Query()],
    service: Annotated[AnalyticsService, Depends(get_analytics_service)],
) -> ApiSuccess[StudyAnalytics]:
    return ApiSuccess(ok=True, data=await service.summary(query.time_zone))
