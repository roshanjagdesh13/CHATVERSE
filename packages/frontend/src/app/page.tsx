import Link from "next/link";
import { Boxes, ArrowRight } from "lucide-react";
export default function Home() {
  return (
    <main className="home">
      <nav>
        <strong>
          <Boxes /> Chatverse
        </strong>
        <Link href="/login">Sign in</Link>
      </nav>
      <section>
        <article>
          <small>CHAT / PLAY / EXPLORE</small>
          <h1>
            Where conversations <em>come alive.</em>
          </h1>
          <p>
            Start a chat. Step into a shared voxel world. Turn “let’s play
            football” into a match with friends.
          </p>
          <Link className="primary" href="/register">
            Create your account <ArrowRight size={18} />
          </Link>
        </article>
        <figure aria-label="A floating voxel garden">
          <div className="island">
            {Array.from({ length: 64 }, (_, i) => (
              <i
                key={i}
                style={{
                  background: ["#99e36b", "#83d55a", "#86dc65", "#98e57d"][
                    (i * i + Math.floor(i / 8)) % 4
                  ],
                }}
              />
            ))}
          </div>
          <div className="tree" />
          <div className="tree small" />
          <div className="person" />
          <div className="person two" />
          <b>Let's play football!</b>
        </figure>
      </section>
    </main>
  );
}
