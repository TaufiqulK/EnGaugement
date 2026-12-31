import type { Insight, PostScore } from './types.ts';

type Part = PostScore['parts'][number]['key'];
const WEAK: Record<Part, [title: string, action: string]> = {
	pull: ['Too few people saw it', 'The idea may be fine. Try it again at your best time, with a stronger first line or opening frame.'],
	grip: ['People saw it but scrolled past', 'Get to the point sooner, and ask for one specific response at the end.'],
	depth: ['People liked it but had nothing to add', 'Give them something to answer or pass on: a question, a choice, or a tip worth sending to a friend.'],
	peers: ['It fell behind similar accounts', 'Look at what your closest rival posted that week, on the Rivals page, and borrow the angle.']
};
const STRONG: Record<Part, string> = {
	pull: 'It reached far more people than usual', grip: 'People who saw it reacted more than usual', depth: 'It got people commenting and sharing', peers: 'It beat similar accounts'
};

/** One lesson from one post. Nothing is said while a post is still collecting engagement. */
export function takeaway(s: Pick<PostScore, 'score' | 'parts' | 'lift'>, format: string): Insight | null {
	if (s.score === null || !s.parts.length) return null;
	const order = [...s.parts].sort((a, b) => b.score - a.score), best = order[0], worst = order[order.length - 1];
	const stat = s.lift < 0.1 ? '<0.1×' : `${s.lift.toFixed(1)}×`, body = `It earned ${s.lift < 0.1 ? 'less than a tenth of' : stat} the interactions of your typical post.`;
	if (s.score >= 70) return { tone: 'good', weight: 1, stat, title: STRONG[best.key], body, action: `Make a follow-up: same topic, same ${format.toLowerCase()} format.` };
	const [title, action] = WEAK[worst.key];
	if (s.score < 42) return { tone: 'act', weight: 1, stat, title, body, action };
	const soft = worst.score < 45;
	return { tone: 'watch', weight: 1, stat, title: soft ? title : 'A normal post for this account', body: body, action: soft ? action : 'Nothing to fix here. Put your effort into the posts that did best and worst.' };
}
