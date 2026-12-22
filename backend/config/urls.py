"""Root URL configuration."""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/leads/", include("apps.leads.urls")),
    path("api/", include("apps.calls.urls")),
]
