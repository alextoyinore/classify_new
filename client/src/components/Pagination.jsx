import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const Pagination = ({ currentPage, totalPages, onPageChange, limit, onLimitChange }) => {
  // If limit/onLimitChange are not provided and totalPages <= 1, hide pagination
  if (totalPages <= 1 && !onLimitChange) return null;

  const getPageNumbers = () => {
    const pages = [];
    const showMax = 5;
    const total = totalPages || 1;
    
    if (total <= showMax) {
      for (let i = 1; i <= total; i++) pages.push(i);
    } else {
      let start = Math.max(1, currentPage - 2);
      let end = Math.min(total, start + showMax - 1);
      
      if (end === total) {
        start = Math.max(1, total - showMax + 1);
      }
      
      for (let i = start; i <= end; i++) pages.push(i);
      
      if (start > 1) {
        if (start > 2) pages.unshift('...');
        pages.unshift(1);
      }
      
      if (end < total) {
        if (end < total - 1) pages.push('...');
        pages.push(total);
      }
    }
    return pages;
  };

  return (
    <div className="pagination-container" style={{ display: 'flex', justifyContent: onLimitChange ? 'space-between' : 'center', flexWrap: 'wrap', gap: 16 }}>
      {onLimitChange && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 500 }}>Show:</span>
          <select
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            style={{
              padding: '6px 12px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              fontSize: '0.85rem',
              background: 'var(--bg-primary)',
              color: 'var(--text-primary)',
              fontWeight: 500,
              cursor: 'pointer',
              outline: 'none'
            }}
          >
            <option value={20}>20 per page</option>
            <option value={50}>50 per page</option>
            <option value={100}>100 per page</option>
            <option value={200}>200 per page</option>
            <option value={500}>500 per page</option>
            <option value={1000}>1000 per page</option>
          </select>
        </div>
      )}

      <div className="pagination-info" style={{ display: 'flex', alignItems: 'center' }}>
        Page <strong>{currentPage || 1}</strong> of <strong>{totalPages || 1}</strong>
      </div>
      
      {totalPages > 1 && (
        <div className="pagination-list">
          <button 
            className="pagination-btn nav-btn" 
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
          >
            <ChevronLeft size={16} />
            <span>Prev</span>
          </button>
          
          {getPageNumbers().map((p, i) => (
            p === '...' ? (
              <span key={`dots-${i}`} className="text-muted" style={{ padding: '0 4px' }}>...</span>
            ) : (
              <button 
                key={p} 
                className={`pagination-btn ${p === currentPage ? 'active' : ''}`}
                onClick={() => onPageChange(p)}
              >
                {p}
              </button>
            )
          ))}
          
          <button 
            className="pagination-btn nav-btn" 
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
          >
            <span>Next</span>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
};

export default Pagination;

