const demoPath = 'sites/docs/src/lib/components/demos/kanban-demo.svelte';

describe('Docs kanban demo composition', () => {
	it('combines Reorder.Board with per-column Reorder.Group lists', () => {
		cy.readFile(demoPath).then((source: string) => {
			const contract = {
				importsReorder: /import\s*\{[^}]*\bReorder\b[^}]*\}\s*from\s*["']motion-start["']/.test(source),
				hasReorderBoard: /<Reorder\.Board\b/.test(source),
				hasReorderGroup: /<Reorder\.Group\b[\s\S]*?\bvalues=\{[\s\S]*?\bonReorder=/.test(source),
				hasReorderItem: /<Reorder\.Item\b[\s\S]*?\bvalue=\{card\}/.test(source),
			};

			expect(contract).to.deep.equal({
				importsReorder: true,
				hasReorderBoard: true,
				hasReorderGroup: true,
				hasReorderItem: true,
			});
		});
	});
});
