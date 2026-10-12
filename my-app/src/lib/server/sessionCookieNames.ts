// Cookie names shared by the app session and legacy PHP session services.
export const APP_SESSION_COOKIE_NAME = "app_session";
export const PHP_SESSION_COOKIE_NAME = process.env.PHP_SESSION_COOKIE_NAME || "PHPSESSID";
