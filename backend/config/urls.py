"""Root URL configuration for the Pomodoro Plus backend.

App- and auth-specific routes are added in later phases. For now this exposes
the admin site and a lightweight health-check endpoint so the scaffold is
verifiable end to end.
"""

from django.contrib import admin
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.urls import include, path
from django.views.decorators.csrf import ensure_csrf_cookie

from core.urls import api_urlpatterns, auth_urlpatterns


@ensure_csrf_cookie
def healthcheck(request):
    # Cross-origin frontends cannot read the API CSRF cookie, so expose the
    # token in the JSON body for credentialed browser clients.
    return JsonResponse({"status": "ok", "csrfToken": get_token(request)})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include(auth_urlpatterns)),
    path("api/", include(api_urlpatterns)),
    path("api/health/", healthcheck, name="health"),
]
