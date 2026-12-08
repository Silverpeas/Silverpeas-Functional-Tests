import type { Browser, Page } from '@playwright/test';
import { expect, signIn, test } from '../../support/fixtures';
import { LoginPage } from '../../support/pages/login-page';
import { ProfilePage } from '../../support/pages/profile-page';
import { usersChangingTheirPassword, type TestUser } from '../../support/users';

/**
 * Change of the password of a user. The users of these tests belong to no pool of users (see
 * support/users.ts): their password is given back at the end of each test, whatever its result.
 */
test.describe('Password change', { tag: '@smoke' }, () => {
  // these tests start from an anonymous session
  test.use({ signedInAs: null });

  test('a user changes their password from their profile', async ({ page, browser }) => {
    const user = usersChangingTheirPassword.fromProfile;
    const newPassword = 'nouveau-mot-de-passe';

    await signIn(page, user);
    const profile = new ProfilePage(page);
    await profile.goto();
    await profile.changePassword(user.password, newPassword);
    await expect(profile.updateSuccess).toBeVisible();
    try {
      await expectSignInRefused(browser, user);
      await expectSignInAccepted(browser, { ...user, password: newPassword });
    } finally {
      await givePasswordBack(browser, user, newPassword);
    }
  });

  test('a user resets their forgotten password with the links received by email',
    async ({ page, browser, mailpit }) => {
      const user = usersChangingTheirPassword.byReset;
      const mailbox = `to:${user.login}@example.org`;
      await mailpit.delete(mailbox);

      // the user asks for the reset of their password from the login page
      const loginPage = new LoginPage(page);
      await loginPage.goto();
      await loginPage.askForPasswordReset(user);
      const [resetRequest] =
        await mailpit.waitFor(`${mailbox} subject:"Demande de réinitialisation de mot de passe"`);
      const resetLink = (await mailpit.text(resetRequest.ID))
        .match(/<(\S+\/CredentialsServlet\/ResetPassword\?key=\S+)>/)?.[1];
      expect(resetLink, 'link to reset the password').toBeDefined();

      // the user follows the link: a new password is generated and sent to them by email
      await page.goto(resetLink!);
      await expect(page.getByText('Mot de passe réinitialisé')).toBeVisible();
      const [resetConfirmation] = await mailpit.waitFor(
        `${mailbox} subject:"Confirmation de réinitialisation de mot de passe"`);
      const newPassword = (await mailpit.text(resetConfirmation.ID))
        .match(/nouveau mot de passe est \*(.+)\* Pour accéder/)?.[1];
      expect(newPassword, 'new password').toBeDefined();
      try {
        await expectSignInRefused(browser, user);
        await expectSignInAccepted(browser, { ...user, password: newPassword! });
      } finally {
        await givePasswordBack(browser, user, newPassword!);
      }
    });
});

/** Runs the given action in a new browser session, closed afterwards. */
async function inNewSession(browser: Browser, action: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext();
  try {
    await action(await context.newPage());
  } finally {
    await context.close();
  }
}

async function expectSignInAccepted(browser: Browser, user: TestUser): Promise<void> {
  await inNewSession(browser, page => signIn(page, user));
}

async function expectSignInRefused(browser: Browser, user: TestUser): Promise<void> {
  await inNewSession(browser, async page => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.signIn(user);
    await expect(page).toHaveURL(/ErrorCode=/);
  });
}

/** The user changes back from their profile their current password to the one of the dataset. */
async function givePasswordBack(browser: Browser, user: TestUser, currentPassword: string): Promise<void> {
  await inNewSession(browser, async page => {
    await signIn(page, { ...user, password: currentPassword });
    const profile = new ProfilePage(page);
    await profile.goto();
    await profile.changePassword(currentPassword, user.password);
    await expect(profile.updateSuccess).toBeVisible();
  });
}
