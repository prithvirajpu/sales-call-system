"""Root URL configuration. Business endpoints are intentionally not wired yet."""

from django.contrib import admin
from django.urls import path

urlpatterns = [
    path("admin/", admin.site.urls),
]
