import { expect, test } from '../../../support/fixtures';
import { SurveyContribution } from '../../../support/pages/classifiable-contributions';
import { classificationOf, labelOf, type PdcValue } from '../../../support/pages/pdc-classification';

/** The Survey instance "Enquêtes" of the space Classification PdC, with the PdC enabled. */
const APPLICATION = 'survey19';

const VALUE = { axis: 'Axe 1', value: 'Axe 1,1' } satisfies PdcValue;
const OTHER_VALUE = { axis: 'Axe 1', value: 'Axe 1,2' } satisfies PdcValue;

test.describe('Classification on the PdC in Survey', () => {

  test('a publisher adds, updates and deletes a position on the PdC of a survey',
    async ({ publisherPage, uniqueName }) => {
      const contribution = new SurveyContribution(publisherPage, APPLICATION);
      await contribution.create(uniqueName('Enquête PdC'));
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
