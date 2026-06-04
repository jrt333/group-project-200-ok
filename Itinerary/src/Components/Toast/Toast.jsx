import React, { useEffect } from 'react';
import './Toast.css';

const Toast = ({ message, type = 'success', visible, onClose }) => {
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      onClose();
    }, 2800);
    return () => clearTimeout(timer);
  }, [visible, onClose]);

  if (!visible) return null;

  const iconMap = {
    success: 'ri-check-line',
    error: 'ri-close-line',
    info: 'ri-information-line',
    warning: 'ri-alert-line',
  };

  return (
    <div className={`toast-container toast-${type}`}>
      <div className="toast-icon">
        <i className={iconMap[type] || iconMap.success}></i>
      </div>
      <span className="toast-message">{message}</span>
    </div>
  );
};

export default Toast;
