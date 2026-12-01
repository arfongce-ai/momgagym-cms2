// 저장(캡처) 시 접힌 details 안쪽이 다른 카드와 겹치지 않게 숨기는지 확인 (DOM 없이 가짜 노드로)
import { describe, it, expect } from 'vitest';
import { hideClosedDetails } from '../ai-measure/core/reportShare';

const el = (tag) => ({ tagName: tag, style: {} });
const details = (open) => { const kids = [el('SUMMARY'), el('DIV')]; return { open, kids, children: kids }; };

describe('hideClosedDetails', () => {
  it('접힌 details 의 summary 외 자식만 숨긴다', () => {
    const closed = details(false);
    const root = { querySelectorAll: (sel) => (sel === 'details:not([open])' ? [closed] : []) };
    expect(hideClosedDetails(root)).toBe(1);
    expect(closed.kids[1].style.display).toBe('none');
    expect(closed.kids[0].style.display).toBeUndefined();
  });
  it('null 이나 details 가 없으면 0', () => {
    expect(hideClosedDetails(null)).toBe(0);
    expect(hideClosedDetails({ querySelectorAll: () => [] })).toBe(0);
  });
});
