import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSubjectLink } from "../services/titleExtras";
import { linkFrom, personLink, studioLink, type SubjectLink } from "../utils/subjectLink";
import { PhotoSubjectKind, QueryKey, SUBJECT_LINK_WAIT_MS } from "../enums";
import type { PhotoSubject } from "../types";

/** Before the CF has answered, or when it couldn't */
const fallbackLink = (subject: PhotoSubject): SubjectLink =>
	subject.kind === PhotoSubjectKind.PERSON ? personLink(subject.name) : studioLink(subject.id);

const linkQuery = (subject: PhotoSubject) => ({
	queryKey: [QueryKey.SUBJECT_LINK, subject.kind, subject.id],
	queryFn: async () => linkFrom(subject, await fetchSubjectLink(subject)) ?? fallbackLink(subject),
	staleTime: Infinity,
});

/**
 * A subject's link when it's tapped, from the same cache (and the same call, if one is under way) as useSubjectLink: in
 * lists, where asking up front would mean a call per row, and in the viewer while it's still looking. The fallback if the
 * CF can't answer, or takes longer than SUBJECT_LINK_WAIT_MS
 */
export function useResolveSubjectLink() {
	const queryClient = useQueryClient();
	return useCallback(
		async (subject: PhotoSubject): Promise<string> => {
			const stored = linkFrom(subject, subject);
			if (stored) return stored.url;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const tooLong = new Promise<SubjectLink>((resolve) => {
				timer = setTimeout(() => resolve(fallbackLink(subject)), SUBJECT_LINK_WAIT_MS);
			});
			const asked = queryClient.fetchQuery(linkQuery(subject)).catch(() => fallbackLink(subject));
			const link = await Promise.race([asked, tooLong]);
			clearTimeout(timer);
			return link.url;
		},
		[queryClient],
	);
}

/**
 * Where the photo viewer's pill goes: a person's IMDb page, a studio's website. Stored with them
 * on the title once anyone has opened them; until then one subjectLink CF call. `resolving` until
 * it answers: `url` is the fallback so far, and a tap goes through useResolveSubjectLink. Never switch the
 * pill off meanwhile, its taps looked lost
 */
export function useSubjectLink(subject: PhotoSubject) {
	const stored = linkFrom(subject, subject);
	const { data, isLoading } = useQuery({ ...linkQuery(subject), enabled: !stored, retry: 1 });
	return { ...(stored ?? data ?? fallbackLink(subject)), resolving: isLoading };
}
