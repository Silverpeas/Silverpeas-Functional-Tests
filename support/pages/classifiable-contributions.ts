import { expect, type Page } from '@playwright/test';
import { KmeliaPage } from './kmelia-page';
import { PdcClassification } from './pdc-classification';

/**
 * A contribution of an application that can be classified on the PdC from its edition form. The
 * applications are accessed directly by their router, outside the portal frame.
 */
export abstract class ClassifiableContribution {
  private contributionId?: string;

  /**
   * @param page the browser page
   * @param componentId the identifier of the application
   * @param savedWithTheContribution true if the classification is saved with the contribution
   * when its form is validated, false if it is saved directly as soon as a position is changed
   */
  protected constructor(readonly page: Page, readonly componentId: string,
                        private readonly savedWithTheContribution: boolean) {
  }

  /** Identifier of the contribution, as known by the PdC. */
  id(): string {
    if (!this.contributionId) throw new Error('The contribution has not been created');
    return this.contributionId;
  }

  /** Creates the contribution with the given name. */
  async create(name: string): Promise<void> {
    this.contributionId = await this.createContribution(name);
  }

  /** Opens the edition form of the contribution and returns its classification on the PdC. */
  async edit(): Promise<PdcClassification> {
    await this.openEditionForm();
    const classification = new PdcClassification(this.page, this.savedWithTheContribution);
    await expect(classification.root).toBeVisible();
    return classification;
  }

  /** Saves the changes of the classification done in the edition form. */
  async save(): Promise<void> {
    if (this.savedWithTheContribution) {
      await this.validateEditionForm();
    }
  }

  protected abstract createContribution(name: string): Promise<string>;

  protected abstract openEditionForm(): Promise<void>;

  protected async validateEditionForm(): Promise<void> {
    throw new Error('The classification is saved directly');
  }

  /** Validates the edition form, the changes being declared as major ones when asked. */
  protected async validateWithMajorChanges(): Promise<void> {
    await this.page.getByRole('link', { name: 'Valider', exact: true }).click();
    await this.page.getByRole('button', { name: /oui, mes modifications sont importantes/i }).click();
  }
}

/** A publication in Kmelia: its classification is edited with its header. */
export class KmeliaContribution extends ClassifiableContribution {
  constructor(page: Page, componentId: string) {
    super(page, componentId, true);
  }

  protected async createContribution(name: string): Promise<string> {
    const kmelia = new KmeliaPage(this.page, this.componentId);
    await kmelia.goto();
    const publication = await kmelia.createPublication({ name });
    return publication.id();
  }

  protected async openEditionForm(): Promise<void> {
    await this.page.goto(`/silverpeas/Rkmelia/${this.componentId}/ViewPublication?PubId=${this.id()}`);
    await this.page.getByRole('link', { name: 'Entête', exact: true }).click();
  }

  protected async validateEditionForm(): Promise<void> {
    await this.page.getByRole('link', { name: 'Valider', exact: true }).last().click();
    await expect(this.page).toHaveURL(/\/(UpdatePublication|ViewPublication)/);
  }
}

/** A news in QuickInfo. */
export class QuickInfoContribution extends ClassifiableContribution {
  private newsId?: string;

  constructor(page: Page, componentId: string) {
    super(page, componentId, true);
  }

  protected async createContribution(name: string): Promise<string> {
    await this.page.goto(`/silverpeas/Rquickinfo/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: 'Créer une actualité' }).first().click();
    await this.page.locator('input[name=Name]').fill(name);
    await this.page.getByRole('link', { name: 'Publier', exact: true }).click();
    await expect(this.page).toHaveURL(/\/SaveAndPublish/);
    // the identifier of the news differs from the one of its publication, known by the PdC
    await this.page.evaluate('update()');
    await expect(this.page).toHaveURL(/\/Edit/);
    this.newsId = await this.page.locator('input[name=Id]').inputValue();
    return this.page.locator('input[name=PubId]').inputValue();
  }

  protected async openEditionForm(): Promise<void> {
    await this.page.goto(`/silverpeas/Rquickinfo/${this.componentId}/View?Id=${this.newsId}`);
    await this.page.evaluate('update()');
    await expect(this.page).toHaveURL(/\/Edit/);
  }

  protected async validateEditionForm(): Promise<void> {
    await this.validateWithMajorChanges();
    await expect(this.page).not.toHaveURL(/\/Edit/);
  }
}

/** A post in a Blog. */
export class BlogContribution extends ClassifiableContribution {
  constructor(page: Page, componentId: string) {
    super(page, componentId, true);
  }

  protected async createContribution(name: string): Promise<string> {
    await this.page.goto(`/silverpeas/Rblog/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: 'Créer un nouveau billet' }).first().click();
    const postId = await this.page.locator('input[name=PostId]').inputValue();
    await this.page.locator('input[name=Title]').fill(name);
    await this.page.getByRole('link', { name: 'Publier', exact: true }).click();
    await expect(this.page).not.toHaveURL(/\/NewPost/);
    return postId;
  }

  protected async openEditionForm(): Promise<void> {
    await this.page.goto(`/silverpeas/Rblog/${this.componentId}/EditPost?PostId=${this.id()}`);
  }

  protected async validateEditionForm(): Promise<void> {
    await this.validateWithMajorChanges();
    await expect(this.page).not.toHaveURL(/\/EditPost/);
  }
}

/** A question in QuestionReply: its classification is saved directly. */
export class QuestionReplyContribution extends ClassifiableContribution {
  private name?: string;

  constructor(page: Page, componentId: string) {
    super(page, componentId, false);
  }

  protected async createContribution(name: string): Promise<string> {
    this.name = name;
    await this.page.goto(`/silverpeas/RquestionReply/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: 'Poser une question' }).first().click();
    await this.page.locator('input[name=title]').fill(name);
    await this.page.getByRole('link', { name: 'Valider', exact: true }).click();
    const question = this.page.getByRole('link', { name, exact: true });
    await expect(question).toBeVisible();
    return (await question.getAttribute('href'))!.replace('#', '');
  }

  protected async openEditionForm(): Promise<void> {
    // the edition form is protected by a token: it is opened from the list of the questions
    await this.page.goto(`/silverpeas/RquestionReply/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: this.name, exact: true }).click();
    await this.page.locator(`a[href*="UpdateQ?QuestionId=${this.id()}&"]`).click();
  }
}

/** A survey: its classification is saved directly. */
export class SurveyContribution extends ClassifiableContribution {
  constructor(page: Page, componentId: string) {
    super(page, componentId, false);
  }

  protected async createContribution(name: string): Promise<string> {
    const validate = this.page.getByRole('link', { name: 'Valider', exact: true });
    await this.page.goto(`/silverpeas/Rsurvey/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: 'Créer une enquête' }).first().click();
    await this.page.locator('input[name=title]').fill(name);
    await this.page.locator('input[name=nbQuestions]').fill('1');
    await validate.click();
    // a single question with two answers
    await this.page.locator('input[name=question]').fill('Êtes-vous satisfait ?');
    await this.page.locator('select[name=questionStyle]').selectOption('radio');
    await this.page.locator('input[name=nbAnswers]').fill('2');
    await validate.click();
    const answers = this.page.locator('input[name^=answer]:visible');
    await expect(answers).toHaveCount(2);
    await answers.nth(0).fill('Oui');
    await answers.nth(1).fill('Non');
    await validate.click();
    await this.page.getByRole('link', { name: 'Terminer Enquête' }).click();
    await expect(this.page).toHaveURL(/\/PreviewSurvey/);
    await validate.click();
    const update = this.updateLink(name);
    await expect(update).toHaveCount(1);
    return (await update.getAttribute('href'))!.match(/updateSurvey\('(\d+)'/)![1];
  }

  protected async openEditionForm(): Promise<void> {
    await this.page.goto(`/silverpeas/Rsurvey/${this.componentId}/Main`);
    await this.page.locator(`a[href^="javascript:updateSurvey('${this.id()}'"]`).click();
    await expect(this.page).toHaveURL(/\/UpdateSurvey/);
  }

  private updateLink(name: string) {
    return this.page.getByRole('link', { name: `Modifier '${name}'`, exact: true });
  }
}

/** An issue of a newsletter in InfoLetter: its classification is saved directly. */
export class InfoLetterContribution extends ClassifiableContribution {
  constructor(page: Page, componentId: string) {
    super(page, componentId, false);
  }

  protected async createContribution(name: string): Promise<string> {
    await this.page.goto(`/silverpeas/RinfoLetter/${this.componentId}/Main`);
    await this.page.getByRole('link', { name: 'Créer une lettre d\'information' }).first().click();
    await this.page.locator('input[name=title]').fill(name);
    await this.page.getByRole('link', { name: 'Valider', exact: true }).click();
    await expect(this.page).toHaveURL(/\/ChangeParutionHeaders/);
    return this.page.locator('input[name=parution]').inputValue();
  }

  protected async openEditionForm(): Promise<void> {
    await this.page.goto(`/silverpeas/RinfoLetter/${this.componentId}/ParutionHeaders?parution=${this.id()}`);
  }
}
