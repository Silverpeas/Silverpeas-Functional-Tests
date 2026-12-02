import { expect, test } from '../../../support/fixtures';
import { QuestionReplyContribution } from '../../../support/pages/classifiable-contributions';
import { classificationOf, labelOf, type PdcValue } from '../../../support/pages/pdc-classification';

/** The QuestionReply instance "Questions-Réponses" of the space Classification PdC, with the PdC enabled. */
const APPLICATION = 'questionReply18';

const VALUE = { axis: 'Axe 1', value: 'Axe 1,1' } satisfies PdcValue;
const OTHER_VALUE = { axis: 'Axe 1', value: 'Axe 1,2' } satisfies PdcValue;

test.describe('Classification on the PdC in QuestionReply', () => {

  test('a publisher adds, updates and deletes a position on the PdC of a question',
    async ({ publisherPage, uniqueName }) => {
      const contribution = new QuestionReplyContribution(publisherPage, APPLICATION);
      await contribution.create(uniqueName('Question PdC'));
      const storedClassification = () =>
        classificationOf(publisherPage, APPLICATION, contribution.id());

      let classification = await contribution.edit();
      await classification.addPosition(VALUE);
      await contribution.save();
      expect(await storedClassification()).toEqual([[labelOf(VALUE)]]);

      classification = await contribution.edit();
      await classification.updatePosition(VALUE, OTHER_VALUE);
      await contribution.save();
      expect(await storedClassification()).toEqual([[labelOf(OTHER_VALUE)]]);

      classification = await contribution.edit();
      await classification.deletePosition(OTHER_VALUE);
      await contribution.save();
      expect(await storedClassification()).toEqual([]);
    });
});
