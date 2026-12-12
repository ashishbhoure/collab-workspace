'use client';

import { ChangeEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { collabUrl, getToken, User } from '../../../../lib/api';
import { colorFor } from '../../../../lib/ui';

interface Peer { clientId: number; name: string; color: string }
export type Status = 'connecting' | 'connected' | 'disconnected';

/**
 * Plain-text collaborative editor on Yjs. The server speaks the y-websocket protocol,
 * so the stock provider handles sync, reconnects and presence.
 */
export default function Editor({ workspaceId, docId, user, readOnly, onStatus }: {
  workspaceId: string;
  docId: string;
  user: User;
  readOnly: boolean;
  onStatus?: (s: Status) => void;
}) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const ydocRef = useRef<Y.Doc | null>(null);
  const selection = useRef<{ start: Y.RelativePosition; end: Y.RelativePosition } | null>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const [text, setText] = useState('');
  const [peers, setPeers] = useState<Peer[]>([]);

  useEffect(() => {
    const doc = new Y.Doc();
    const ytext = doc.getText('content');
    ydocRef.current = doc;

    const provider = new WebsocketProvider(collabUrl(), `${workspaceId}/${docId}`, doc, {
      params: { token: getToken() ?? '' },
    });
    provider.awareness.setLocalStateField('user', { id: user.id, name: user.name, color: colorFor(user.id) });

    provider.on('status', ({ status }: { status: Status }) => onStatus?.(status));

    const syncText = () => {
      // Keep the caret anchored to the same character when someone else edits.
      const saved = selection.current;
      if (saved) {
        const s = Y.createAbsolutePositionFromRelativePosition(saved.start, doc);
        const e = Y.createAbsolutePositionFromRelativePosition(saved.end, doc);
        if (s && e) pendingSelection.current = { start: s.index, end: e.index };
      }
      setText(ytext.toString());
    };
    ytext.observe((_event, tr) => {
      if (!tr.local) syncText();
    });
    syncText();

    const updatePeers = () => {
      const list: Peer[] = [];
      provider.awareness.getStates().forEach((state, clientId) => {
        if (clientId !== doc.clientID && state.user) list.push({ clientId, ...state.user });
      });
      setPeers(list);
    };
    provider.awareness.on('change', updatePeers);
    updatePeers();

    return () => {
      provider.awareness.off('change', updatePeers);
      provider.destroy();
      doc.destroy();
      ydocRef.current = null;
    };
  }, [workspaceId, docId, user, onStatus]);

  // Restore caret after a remote change re-rendered the textarea.
  useLayoutEffect(() => {
    const el = areaRef.current;
    const sel = pendingSelection.current;
    if (el && sel && document.activeElement === el) el.setSelectionRange(sel.start, sel.end);
    pendingSelection.current = null;
  }, [text]);

  const rememberSelection = () => {
    const el = areaRef.current;
    const doc = ydocRef.current;
    if (!el || !doc) return;
    const ytext = doc.getText('content');
    selection.current = {
      start: Y.createRelativePositionFromTypeIndex(ytext, el.selectionStart),
      end: Y.createRelativePositionFromTypeIndex(ytext, el.selectionEnd),
    };
  };

  function onChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const doc = ydocRef.current;
    if (!doc || readOnly) return;
    const next = e.target.value;
    const ytext = doc.getText('content');
    const prev = ytext.toString();

    // Minimal diff: common prefix + common suffix, so only the changed span becomes a CRDT op.
    let start = 0;
    const max = Math.min(prev.length, next.length);
    while (start < max && prev[start] === next[start]) start++;
    let endPrev = prev.length;
    let endNext = next.length;
    while (endPrev > start && endNext > start && prev[endPrev - 1] === next[endNext - 1]) {
      endPrev--;
      endNext--;
    }
    doc.transact(() => {
      if (endPrev > start) ytext.delete(start, endPrev - start);
      if (endNext > start) ytext.insert(start, next.slice(start, endNext));
    });
    setText(next);
    rememberSelection();
  }

  return (
    <div className="editor">
      <div className="presence" data-testid="presence">
        {peers.length === 0 ? (
          <span className="muted small">Only you</span>
        ) : (
          peers.map((p) => (
            <span key={p.clientId} className="chip" style={{ background: p.color }} data-testid="peer">
              {p.name}
            </span>
          ))
        )}
      </div>
      <textarea
        ref={areaRef}
        value={text}
        readOnly={readOnly}
        onChange={onChange}
        onSelect={rememberSelection}
        onKeyUp={rememberSelection}
        onClick={rememberSelection}
        placeholder={readOnly ? 'You have read-only access' : 'Start typing. Everyone in this document sees it live.'}
        spellCheck
        data-testid="editor"
      />
    </div>
  );
}
