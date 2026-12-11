/**
 * Public student photo gate.
 *
 * `User.profilePhoto` must NEVER appear in unauthenticated/public APIs by default.
 * Approving an achievement image is NOT consent to publish a student's personal photo.
 *
 * There is currently no trusted, explicit, independent publication-consent setting in the
 * data model, and none is assumed or created. Until one is introduced and wired here,
 * this returns null so the UI falls back to the gendered default avatar.
 */
export const publicStudentPhoto = (_user: unknown): string | null => null;
