/** A few layout rules the shared stylesheet does not have (two-column lead page, timeline, steps). */
export function AdminExtraStyles() {
  return (
    <style>{`
      .cols-main { display: grid; gap: 16px; grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr); align-items: start; }
      @media (max-width: 1000px) { .cols-main { grid-template-columns: 1fr; } }
      .timeline { list-style: none; margin: 0; padding: 0; }
      .timeline li { position: relative; padding: 0 0 12px 18px; font-size: 13.5px; }
      .timeline li::before { content: ''; position: absolute; left: 3px; top: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--teal); }
      .timeline li::after { content: ''; position: absolute; left: 6px; top: 16px; bottom: 0; width: 1px; background: var(--line); }
      .timeline li:last-child::after { display: none; }
      .kv { display: grid; grid-template-columns: 110px 1fr; gap: 4px 10px; font-size: 14px; }
      .kv dt { color: var(--muted); }
      .kv dd { margin: 0; word-break: break-word; }
      .checklist { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
      .checklist li { display: grid; grid-template-columns: 26px 1fr auto; gap: 10px; align-items: start; }
      .checklist .tick { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; background: var(--grey-soft); color: var(--muted); }
      .checklist .tick.done { background: var(--green-soft); color: var(--green); }
      .check-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 6px 16px; }
      .mini-track { background: var(--grey-soft); border-radius: 6px; height: 8px; overflow: hidden; margin-top: 6px; }
      .mini-track > div { background: var(--teal); height: 100%; }
      .list-plain { list-style: none; margin: 0; padding: 0; }
      .list-plain > li { padding: 10px 0; border-bottom: 1px solid var(--line); }
      .list-plain > li:last-child { border-bottom: 0; padding-bottom: 0; }
      .list-plain > li:first-child { padding-top: 0; }
      details.fold > summary { cursor: pointer; font-weight: 600; color: var(--navy); }
      .steps { margin: 6px 0 12px; padding-left: 20px; font-size: 14px; }
      .steps li { margin-bottom: 4px; }
    `}</style>
  );
}
