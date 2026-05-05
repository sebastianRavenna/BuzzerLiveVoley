export function FaltasIndicator({ faltas }: { faltas: number }) {
  return (
    <div className="flex justify-center gap-0.5 sm:gap-1 mt-0.5 sm:mt-1">
      {[1, 2, 3, 4].map((n) => (
        <div
          key={n}
          className={`w-2 h-2 sm:w-3 sm:h-3 rounded-full border sm:border-2 transition-colors ${
            n <= faltas ? 'bg-red-500 border-red-500' : 'border-gray-600'
          }`}
        />
      ))}
    </div>
  );
}
