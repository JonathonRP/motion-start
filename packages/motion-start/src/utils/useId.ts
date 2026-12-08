let idCounter = 0;

export function useId(): string {
	return (idCounter++).toString();
}
