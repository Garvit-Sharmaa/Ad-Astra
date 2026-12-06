const LoadingSpinner = () => {
  return (
    <div className="typing-indicator flex items-center justify-center space-x-1.5" aria-label="Loading">
      <span className="bg-current" />
      <span className="bg-current" />
      <span className="bg-current" />
    </div>
  );
};

export default LoadingSpinner;
