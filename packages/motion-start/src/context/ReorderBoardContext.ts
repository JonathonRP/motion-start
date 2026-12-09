import { createContext } from 'svelte';
import type { ReorderBoardContext as ReorderBoardContextProps } from '../components/Reorder/types.js';

const [getReorderBoardContext, setReorderBoardContext] = createContext<ReorderBoardContextProps | null>();

function useReorderBoardContext() {
	try {
		return getReorderBoardContext();
	} catch {
		return null;
	}
}

export { useReorderBoardContext, setReorderBoardContext };
