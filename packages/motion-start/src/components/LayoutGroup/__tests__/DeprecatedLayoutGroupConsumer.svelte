<script lang="ts">
import { useDeprecatedLayoutGroupContext } from '../../../context/LayoutGroupContext.svelte.js';

interface Props {
	id: string;
}

let { id }: Props = $props();
const deprecatedId = useDeprecatedLayoutGroupContext();
</script>

<output data-testid={id}>{deprecatedId ?? 'null'}</output>
