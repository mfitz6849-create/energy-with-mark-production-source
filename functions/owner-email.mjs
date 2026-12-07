export const AUTHORIZED_OWNER_EMAIL = "mark@energywithmark.com.au";

export function isAuthorizedOwnerEmail(email) {
  return typeof email === "string"
    && email.trim().toLowerCase() === AUTHORIZED_OWNER_EMAIL;
}
