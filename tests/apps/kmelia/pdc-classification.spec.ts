import { expect, test } from '../../../support/fixtures';
import { KmeliaContribution } from '../../../support/pages/classifiable-contributions';
import { classificationOf, labelOf, type PdcValue } from '../../../support/pages/pdc-classification';

/** The Kmelia instance "Documentation" of the space Classification PdC, with the PdC enabled. */
const APPLICATION = 'kmelia15';

const VALUE = { axis: 'Axe 1', value: 'Axe 1,1' } satisfies PdcValue;
const OTHER_VALUE = { axis: 'Axe 1', value: 'Axe 1,2' } satisfies PdcValue;

test.describe('Classification on the PdC in Kmelia', () => {

  test('a publisher adds, updates and deletes a position on the PdC of a publication',
    async ({ publisherPage, uniqueName }) => {
      const contribution = new KmeliaContribution(publisherPage, APPLICATION);
      await contribution.create(uniqueName('Publication PdC'));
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
