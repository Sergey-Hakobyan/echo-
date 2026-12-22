import { useState, useEffect, useCallback } from "react";
import useVoiceAssistant from "./hooks/useVoiceAssistant";
import HandTracker from "./components/HandTracker/HandTracker";
import Sphere from "./components/Sphere/Sphere";
import DocumentView from "./components/DocumentView";
import "./App.css";

function App() {
  const [expanded, setExpanded] = useState(false);
  const [openness, setOpenness] = useState(0.45);
  const { speaking, analyserRef, resetVoice } = useVoiceAssistant(!expanded);

  const [file, setFile] = useState(null);
  const close = useCallback(() => setFile(null), []);
  useEffect(() => window.echo?.onDocument?.(doc => {
    setExpanded(false);
    setFile(doc);
  }), []);

  function toggleMode() {
    resetVoice();
    setExpanded(current => !current);
  }

  return (
    <main className="app">
      {file ? <DocumentView file={file} close={close}/> : <>
      {expanded && <HandTracker onOpennessChange={setOpenness} />}
      <div className="orb">
        <Sphere
          openness={expanded ? openness : 0.45}
          speaking={speaking}
          analyserRef={analyserRef}
        />
      </div>
      <button className="expand" aria-pressed={expanded} onClick={toggleMode}>
        expand
      </button>
      </>}
    </main>
  );
}

export default App;
