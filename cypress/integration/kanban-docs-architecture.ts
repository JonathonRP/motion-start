const demoPath = 'sites/docs/src/lib/components/demos/kanban-demo.svelte';

/**
 * These specs pin down the docs kanban demo's `Reorder.Board` contract:
 *
 *  - columns live inside `<Reorder.Board>` with per-column `Reorder.Group`
 *    arrays rather than manual pointer hit-testing or `layoutId` workarounds;
 *  - Reorder.Group/Reorder.Item keep their default semantic `<ul>`/`<li>`
 *    elements (no `as` overrides).
 */
describe('Docs kanban demo architecture contract', () => {
	it('wraps per-column Reorder.Group lists in Reorder.Board', () => {
		cy.readFile(demoPath).then((source: string) => {
			expect(source).to.match(/<Reorder\.Board\b[\s\S]*<Reorder\.Group\b[\s\S]*<\/Reorder\.Board>/);

			const groupOpenTags = source.match(/<Reorder\.Group\b[\s\S]*?>/g) ?? [];
			expect(groupOpenTags.length, 'expected at least one Reorder.Group').to.be.at.least(1);

			const valuesExpressions = groupOpenTags.map((tag) => tag.match(/\bvalues=\{([^}]*)\}/)?.[1]?.trim());
			expect(
				valuesExpressions.every((expression) => expression === 'columns[column]'),
				`every Reorder.Group should receive its column array, found:\n${valuesExpressions.join('\n---\n')}`
			).to.equal(true);
		});
	});

	it('uses the default semantic ul/li elements for Reorder.Group and Reorder.Item', () => {
		cy.readFile(demoPath).then((source: string) => {
			const groupOverridesElement = /<Reorder\.Group\b[^>]*\bas=/.test(source);
			const itemOverridesElement = /<Reorder\.Item\b[^>]*\bas=/.test(source);

			expect(groupOverridesElement, 'Reorder.Group should not override its default <ul> with `as`').to.equal(false);
			expect(itemOverridesElement, 'Reorder.Item should not override its default <li> with `as`').to.equal(false);
		});
	});
});
