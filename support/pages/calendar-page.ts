import { expect, type FrameLocator, type Page } from '@playwright/test';

/**
 * A calendar displayed in the content part of the portal: either a shared one (Almanach
 * application) or the personal calendar of the user (userCalendar). Its pages navigate through the
 * portal, so they have to be displayed in it.
 */
export class CalendarPage {
  readonly content: FrameLocator;

  /**
   * @param page the browser page
   * @param router the URI of the router of the calendar (e.g. /silverpeas/Ralmanach/almanach3)
   */
  private constructor(readonly page: Page, readonly router: string) {
    this.content = page.frameLocator('#MyMain');
  }

  /** Opens in the portal the shared calendar of the given Almanach application. */
  static async openShared(page: Page, componentId: string): Promise<CalendarPage> {
    await page.goto(`/silverpeas/Component/${componentId}`);
    const calendar = new CalendarPage(page, `/silverpeas/Ralmanach/${componentId}`);
    await expect(calendar.content.getByRole('link', { name: 'Créer un évènement' })).toBeVisible();
    return calendar;
  }

  /** Opens in the portal the personal calendar of the user with the given identifier. */
  static async openPersonal(page: Page, userId: string): Promise<CalendarPage> {
    await page.goto('/silverpeas/look/jsp/MainFrame.jsp');
    await page.waitForLoadState('load');
    const router = `/silverpeas/RuserCalendar/userCalendar${userId}_PCI`;
    await expect(async () => {
      await page.evaluate(uri => (window as any).spWindow.loadContent(uri), `${router}/Main`);
      await expect(page.frameLocator('#MyMain').getByRole('link', { name: 'Créer un évènement' }))
        .toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    return new CalendarPage(page, router);
  }

  /**
   * Creates an event with the given title, today, and opens its page. Returns the URI of the page
   * of the event.
   */
  async createEventAndOpenIt(title: string): Promise<string> {
    await this.content.getByRole('link', { name: 'Créer un évènement' }).click();
    await this.content.locator('#sp_cal_event_form_main_title').fill(title);
    await this.content.getByText('Valider', { exact: true }).click();
    await this.content.getByText(title).first().click();
    await this.content.getByText(/voir plus/i).first().click();
    await expect(this.content.getByText(title).first()).toBeVisible();
    await expect.poll(() => this.contentUrl()).toContain('/calendars/occurrences/');
    return new URL(this.contentUrl()).pathname;
  }

  private contentUrl(): string {
    return this.page.frames().find(f => f.name() === 'MyMain')?.url() ?? '';
  }
}
