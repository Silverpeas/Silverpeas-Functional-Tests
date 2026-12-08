import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The identity tab of the profile of the signed-in user (RMyProfil), in which the user changes
 * their password.
 */
export class ProfilePage {
  readonly oldPassword: Locator;
  readonly newPassword: Locator;
  readonly newPasswordConfirmation: Locator;
  readonly validate: Locator;
  /** message displayed once the profile has been successfully updated */
  readonly updateSuccess: Locator;
  /** message displayed when the update of the profile failed */
  readonly updateError: Locator;

  constructor(readonly page: Page) {
    this.oldPassword = page.locator('input[name="OldPassword"]');
    this.newPassword = page.locator('#newPassword');
    this.newPasswordConfirmation = page.locator('#newPasswordConfirmation');
    this.validate = page.getByRole('link', { name: 'Valider', exact: true });
    this.updateSuccess = page.locator('.inlineMessage-ok');
    this.updateError = page.locator('.inlineMessage-nok');
  }

  async goto(): Promise<void> {
    await this.page.goto('/silverpeas/RMyProfil/jsp/MyInfos');
    await expect(this.oldPassword).toBeVisible();
  }

  /**
   * Changes the password of the user, checked against the password rules before the profile is
   * submitted.
   */
  async changePassword(oldPassword: string, newPassword: string): Promise<void> {
    await this.oldPassword.fill(oldPassword);
    await this.newPassword.fill(newPassword);
    await this.newPasswordConfirmation.fill(newPassword);
    await this.validate.click();
    await expect(this.page).toHaveURL(/\/RMyProfil\/jsp\/UpdateMyInfos/);
  }
}
