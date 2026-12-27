import { parseCookiePairs } from './cookies';

describe('parseCookiePairs', () => {
  it('decodes cookie keys and values in source order', () => {
    expect(parseCookiePairs('first=one; second=two%20words')).toEqual([
      ['first', 'one'],
      ['second', 'two words'],
    ]);
  });

  it('keeps duplicate cookie entries in source order', () => {
    expect(parseCookiePairs('dup=first; dup=second')).toEqual([
      ['dup', 'first'],
      ['dup', 'second'],
    ]);
  });

  it('ignores invalid pairs and keeps malformed values fail-closed', () => {
    expect(
      parseCookiePairs('missing; =empty-key; bad=%E0%A4%A; good=value'),
    ).toEqual([
      ['bad', ''],
      ['good', 'value'],
    ]);
  });

  it('ignores malformed encoded keys', () => {
    expect(parseCookiePairs('%E0%A4%A=value; good=value')).toEqual([
      ['good', 'value'],
    ]);
  });
});
