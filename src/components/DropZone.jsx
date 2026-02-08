import { useCallback } from 'react';
import { useAppState } from '../context/AppContext';
import { useAppActions } from '../hooks/useAppActions';
import './DropZone.css';

export default function DropZone() {
  const { state } = useAppState();
  const { loadImage } = useAppActions();

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.currentTarget.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file) loadImage(file);
    },
    [loadImage]
  );

  const onDragOver = (e) => {
    e.preventDefault();
    e.currentTarget.classList.add('drag-over');
  };

  const onDragLeave = (e) => e.currentTarget.classList.remove('drag-over');

  const onChange = (e) => {
    if (e.target.files.length) loadImage(e.target.files[0]);
  };

  if (state.stage !== 'upload') return null;

  return (
    <div
      className="drop-zone"
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
    >
      <div className="dz-icon">📁</div>
      <p className="dz-title">Drop a T-pose character image here</p>
      <label className="btn primary" htmlFor="sprite-upload">
        Browse Files
      </label>
      <input
        id="sprite-upload"
        type="file"
        accept=".png,.jpg,.jpeg,.webp"
        style={{ display: 'none' }}
        onChange={onChange}
      />
      <span className="dz-hint">
        PNG (transparent) · JPG · WebP &nbsp;|&nbsp; 512–2048 px recommended
      </span>
    </div>
  );
}
