import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { docs } from '../.velite/index.js';
import removeMd from 'remove-markdown';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

// Inlined from @svecodocs/kit's `cleanMarkdown`. That helper lives in
// `dist/utils.js`, which the package does not expose through its exports map,
// so importing it meant reaching into node_modules by relative path - which
// only resolved while the docs had their own non-hoisted install, and which
// disappeared entirely in @svecodocs/kit 0.5.x.
function cleanMarkdown(raw) {
	// Protect fenced code blocks and inline code spans from remove-markdown's
	// link parser, which otherwise mistakes bracketed expressions like
	// `lists[column]` or `T[]` followed later by `(/docs/...)` for a single
	// Markdown link spanning across them.
	const codeBlocks = [];
	const withPlaceholders = raw
		.replace(/```[^\n]*\r?\n[\s\S]*?```/g, (block) => {
			const index = codeBlocks.length;
			const stripped = block.replace(/^```[^\n]*\r?\n?/, '').replace(/```$/, '');
			codeBlocks.push(stripped);
			return `@@CODEBLOCK_${index}@@`;
		})
		.replace(/(`+)([^`\r\n]+?)\1/g, (_match, _ticks, content) => {
			const index = codeBlocks.length;
			codeBlocks.push(content);
			return `@@CODEBLOCK_${index}@@`;
		});

	let cleaned = removeMd(withPlaceholders, {
		replaceLinksWithURL: true,
		gfm: true,
		useImgAltText: true,
	});

	for (let i = 0; i < codeBlocks.length; i++) {
		cleaned = cleaned.replace(`@@CODEBLOCK_${i}@@`, () => codeBlocks[i]);
	}

	return cleaned.replaceAll('\n', ' ').replaceAll('\t', ' ');
}

export function buildDocsSearchIndex() {
	return docs.map((doc) => ({
		title: doc.title,
		href: `/docs/${doc.slug}`,
		description: doc.description,
		content: cleanMarkdown(doc.raw),
	}));
}

const searchData = buildDocsSearchIndex();

writeFileSync(resolve(__dirname, '../src/routes/api/search.json/search.json'), JSON.stringify(searchData), {
	flag: 'w',
});
