"""URL routes for the Leads app."""

from django.urls import path

from apps.leads.views import LeadListCreateView, LeadLookupView

app_name = "leads"

urlpatterns = [
    path("", LeadListCreateView.as_view(), name="lead-list-create"),
    path("lookup/", LeadLookupView.as_view(), name="lead-lookup"),
]
