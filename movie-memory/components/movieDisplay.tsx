export default function MovieDisplay({ title }: { title: string }) {
  return (
    <div className="w-full text-center p-4">
      <p className="text-white text-lg">Your favourite movie</p>
      <h1 className="text-2xl font-bold text-white">{title}</h1>
    </div>
  );
}
