import Image from "next/image";

type UserCardProps = {
  name: string | null;
  image: string | null;
  email: string;
};

export default function UserCard({ user }: { user: UserCardProps }) {
  let { name, image } = user;
  const email = user.email;
  if (!name) {
    name = email.split("@")[0];
  }
  if (!image) {
    image = `https://ui-avatars.com/api/?name=${name}`;
  }
  return (
    <div className="flex items-center gap-4">
      <Image
        src={image}
        alt={name}
        width={50}
        height={50}
        className="rounded-full ring-2 ring-[#5227FF]"
      />
      <div>
        <h1 className="text-2xl font-bold text-white">{name}</h1>
        <p className="text-white/60">{email}</p>
      </div>
    </div>
  );
}
