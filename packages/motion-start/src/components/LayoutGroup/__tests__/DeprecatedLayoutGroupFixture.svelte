<script lang="ts">
import { setDeprecatedLayoutGroupContext } from '../../../context/LayoutGroupContext.svelte.js';
import LayoutGroup from '../LayoutGroup.svelte';
import DeprecatedLayoutGroupConsumer from './DeprecatedLayoutGroupConsumer.svelte';
import LayoutGroupConsumer from './LayoutGroupConsumer.svelte';

setDeprecatedLayoutGroupContext('legacy-group');
</script>

<DeprecatedLayoutGroupConsumer id="deprecated-value" />
<LayoutGroup id="child">
	<LayoutGroupConsumer id="inherited-layout-group" />
</LayoutGroup>
