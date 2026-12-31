import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cell } from '../src/lib/server/posts';
import { dateReader, parseCsv, readPosts } from '../src/lib/server/csv';

const ymd = (t: number) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };

test('quoted cells keep their commas, quotes and line breaks', () => {
	assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n\r\n'), [['a', 'b'], ['x, "y"\nz', '2']]);
	assert.deepEqual(parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
});

test('one unmistakable date settles day and month order for the whole file', () => {
	const eu = dateReader(['05/06/2026', '31/12/2025']);
	assert.equal(ymd(eu.read('05/06/2026')), '2026-6-5'); assert.ok(eu.sure);
	const us = dateReader(['05/06/2026', '12/31/2025 5:30 PM']);
	assert.equal(ymd(us.read('05/06/2026')), '2026-5-6');
	assert.equal(new Date(us.read('12/31/2025 5:30 PM')).getHours(), 17);
});

test('ambiguous dates are flagged, and impossible ones refused', () => {
	assert.equal(dateReader(['05/06/2026']).order, 'month'); assert.equal(dateReader(['05/06/2026']).sure, false);
	assert.equal(dateReader(['05.06.2026']).order, 'day');
	const eu = dateReader(['30/01/2026']);
	assert.ok(Number.isNaN(eu.read('31/02/2026'))); assert.ok(Number.isNaN(eu.read('05/14/2026')));
	assert.equal(dateReader(['2026-03-04']).order, null);
	assert.equal(ymd(dateReader(['13/02/26']).read('13/02/26')), '2026-2-13');
});

test('a European export reads thousands and dates correctly', () => {
	const { posts, skipped } = readPosts('Date;Description;Impressions;Likes;Comments\n31.01.2026;Eins;1.234;56;7\n01.02.2026;Zwei;12.345.678;1.000;0\nnope;x;1;1;1\n');
	assert.equal(skipped, 1); assert.equal(posts.length, 2);
	assert.equal(posts[0].views, 1234); assert.equal(posts[1].views, 12345678); assert.equal(posts[1].likes, 1000);
	assert.equal(ymd(posts[1].publishedAt), '2026-2-1');
});

test('missing numbers stay unknown instead of becoming zero, and files without data are explained', () => {
	const [p] = readPosts('date,likes,views\n2026-01-05,1.2K,\n').posts;
	assert.equal(p.likes, 1200); assert.equal(p.views, null); assert.equal(p.saves, null);
	assert.throws(() => readPosts('date,name\n2026-01-01,x'), /engagement columns/);
	assert.throws(() => readPosts('name,likes\nx,1'), /No date column/);
	assert.throws(() => readPosts('date,likes'), /no rows/);
});

test('exported cells cannot run as spreadsheet formulas', () => {
	assert.equal(cell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`); assert.equal(cell('@me'), "'@me"); assert.equal(cell('+1'), "'+1");
	assert.equal(cell('a, b'), '"a, b"'); assert.equal(cell(-3), '-3'); assert.equal(cell(null), '');
});
