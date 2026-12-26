// Predictions for choosing a layout, not DOM coordinates. Keep a bounded
// frontier so complexity grows with the number of zones, not their product.
export function layoutFrame(width = 390, height = 760, count = 1) {
  const pad = width < 344 ? 16 : width < 375 ? 20 : 24;
  const columns = width < 640 ? 1 : Math.min(count, width >= 882 ? 3 : 2);
  return { width, height, columns, pad, section:width < 375 ? 24 : 32,
    row:width < 375 ? 52 : 56, content:(width - (columns+1)*pad)/columns };
}

function ordering({ zone, group }) {
  if (zone.tasks.some(t => t.reason === 'attention')) return [0,'attention'];
  if (zone.tasks.some(t => t.reason === 'process')) return [1,'process'];
  if (zone.columns) return [2,'readings'];
  const power = group.capabilities.find(c => c.id === zone.powerId);
  if (zone.parallelLevel) {
    if (power?.value === false) return [5,'initially-off'];
    if (zone.tasks.some(t => t.pattern === 'level' && t.purposes.some(p => p.control === 'range'))) {
      return [3,'adjustable-level'];
    }
  }
  return [4,'location'];
}

const criteria = ['visibility','alignment','movement','effort','length'];
function compare(a,b) {
  for (const key of criteria) if (a[key] !== b[key]) return a[key] - b[key];
  return 0;
}

export function composeFrame(entries, frame, header) {
  const { columns, height, pad } = frame;
  const order = entries.map(entry => {
    const [rank,reason] = ordering(entry);
    return { ...entry, rank, reason };
  }).sort((a,b) => a.rank-b.rank || (a.group.label ?? '').localeCompare(b.group.label ?? '','ko',{ numeric:true }));
  const first = { top:header, baseline:header, bottom:header, baseBottom:header,
    visibility:0, alignment:0, movement:0, effort:0, length:0, details:0, selections:[] };
  let frontier = [first];
  for (const [i,entry] of order.entries()) {
    const next = [];
    for (const state of frontier) {
      const newRow = i > 0 && i % columns === 0;
      const top = newRow ? state.bottom + pad : state.top;
      const baseline = newRow ? state.baseBottom + pad : state.baseline;
      for (const option of entry.choices) {
        // Repeated controls share one disclosure pattern throughout.
        if (state.selections.some(s =>
          (s.option.detailsEligible && option.detailsEligible && s.option.separateDetails !== option.separateDetails) ||
          (s.option.channelsEligible && option.channelsEligible && s.option.compactChannels !== option.compactChannels))) continue;
        const bottom = Math.max(state.bottom,top + option.estimate);
        const baseBottom = Math.max(state.baseBottom,baseline + entry.core);
        const end = top + option.primaryEnd;
        const shift = Math.max(0,top - baseline);
        // Only penalize moving the primary itself. A channel editor below
        // the brightness control cannot make that control more visible.
        const visibility = state.visibility + Math.max(0, end - height);
        const alignment = state.alignment + option.penalties.comparison + option.penalties.repetition;
        const effort = state.effort + option.cost;
        const selection = { id:entry.zone.id, orderReason:entry.reason, option,
          top, primaryEnd:end, baselineTop:baseline, shift, bottom:top+option.estimate };
        const details = state.details + option.details;
        next.push({ top, baseline, bottom, baseBottom, visibility, alignment, effort, details,
          movement:state.movement + Math.max(0,shift-8), length:bottom+details,
          selections:[...state.selections,selection] });
      }
    }
    // Collapse equivalent paths before pruning. Keep both expanded and
    // compact alternatives when the next row could cross the viewport.
    const seen = new Set();
    frontier = next.sort(compare).filter(s => {
      const key = [s.top,s.bottom,s.visibility,s.alignment,s.movement].join('/');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0,8);
  }
  const best = frontier[0];
  return {
    estimates:best.selections.map(({option,...bounds}) => ({...bounds, compactChannels:option.compactChannels})),
    displayOrder:order.map(e=>e.zone.id),
    estimatedHeight:best.length+pad,
    choices:new Map(best.selections.map(s => [s.id,s.option])),
    alternatives:frontier.map((s,i)=>({
      variant:s.selections.map(({option})=>option.separateDetails ? 'controls-first' : option.compactChannels ? 'summary' :
        option.fold ? 'disclosure' : option.paired ? 'pair' : option.compact ? 'compact' : 'expanded'),
      rejected:i>0, reason:criteria.find(k=>best[k]!==s[k]) ?? (i ? 'equivalent' : 'selected'),
      primaryOverflow:s.visibility, estimatedHeight:s.length+pad,
    })),
  };
}
