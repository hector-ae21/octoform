/** Notes a command prints about how it was invoked or configured. */

/** Say on stderr that the single-`owner` configuration form can be converted. */
export function noteSingleOwnerForm(singleOwnerForm: boolean): void {
  if (!singleOwnerForm) return;
  console.error(
    'Note: this configuration uses the single "owner" form. It keeps working in 0.x; ' +
      "'octoform config migrate' converts it.",
  );
}
