import Header from './components/Header';
import DropZone from './components/DropZone';
import AnimationCanvas from './components/AnimationCanvas';
import RigPanel from './components/RigPanel';
import AnimationPanel from './components/AnimationPanel';
import ExportPanel from './components/ExportPanel';
import { useAppState } from './context/AppContext';
import './App.css';

function App() {
  const { state } = useAppState();

  return (
    <div className="app-layout">
      <Header />

      {state.stage === 'upload' && <DropZone />}

      {state.stage === 'processing' && (
        <div className="processing-screen">
          <div className="spinner" />
          <p>{state.status}</p>
        </div>
      )}

      {state.stage === 'ready' && (
        <div className="workspace">
          <RigPanel />
          <main className="canvas-area">
            <AnimationCanvas />
          </main>
          <div className="right-panels">
            <AnimationPanel />
            <ExportPanel />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
