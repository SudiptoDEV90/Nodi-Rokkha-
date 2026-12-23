import { ArrowLeft, ExternalLink, Github, Linkedin } from 'lucide-react';
import { TEAM_INFO, TEAM_MEMBERS, type TeamMember } from '../data/teamConfig';

interface OurTeamPageProps {
  onBackToPortal: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isSafeHttpsUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafePhotoUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/assets/') && !url.includes('..')) {
    return true;
  }
  return isSafeHttpsUrl(url);
}

function MemberAvatar({ member }: { member: TeamMember }) {
  const validPhoto = member.photoUrl && isSafePhotoUrl(member.photoUrl) ? member.photoUrl : '';
  if (validPhoto) {
    return (
      <img
        src={validPhoto}
        alt={member.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="w-20 h-20 rounded-full object-cover object-top border border-stone-200 bg-white shrink-0"
      />
    );
  }
  return (
    <div
      aria-label={`${member.name} avatar placeholder`}
      className="w-20 h-20 rounded-full bg-[#0e5a6d]/12 border border-[#0e5a6d]/25 text-[#0e5a6d] font-display text-xl font-semibold flex items-center justify-center shrink-0"
    >
      {getInitials(member.name)}
    </div>
  );
}

export function OurTeamPage({ onBackToPortal }: OurTeamPageProps) {
  return (
    <section className="w-full max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 space-y-8 sm:space-y-10">
      <div className="space-y-4 pb-6 border-b border-stone-200">
        <button
          type="button"
          onClick={onBackToPortal}
          className="text-xs font-medium text-[#0e5a6d] hover:underline inline-flex items-center gap-1.5 py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to {TEAM_INFO.projectName}
        </button>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-stone-900 tracking-tight">
              Our Team — {TEAM_INFO.teamName}
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              {TEAM_INFO.description}
            </p>
          </div>
        </div>
      </div>

      {/* Responsive Team Grid: single column on mobile, grid on desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {TEAM_MEMBERS.map((member) => {
          const hasGithub = isSafeHttpsUrl(member.githubUrl);
          const hasLinkedin = isSafeHttpsUrl(member.linkedinUrl);

          return (
            <article
              key={member.id}
              className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 flex flex-col items-center text-center justify-between gap-4"
            >
              <div className="flex flex-col items-center gap-3.5">
                <MemberAvatar member={member} />
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-semibold text-stone-900">
                    {member.name}
                  </h2>
                  <p className="text-xs font-medium text-[#0e5a6d] leading-snug">
                    {member.role}
                  </p>
                </div>
                {member.bio && (
                  <p className="text-xs text-stone-600 leading-relaxed">{member.bio}</p>
                )}
              </div>

              {(hasGithub || hasLinkedin) && (
                <div className="flex items-center justify-center gap-2 pt-3 border-t border-stone-100 w-full">
                  {hasGithub && (
                    <a
                      href={member.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 min-h-[38px] text-xs font-medium text-stone-700 bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100 hover:text-stone-900 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Github className="w-3.5 h-3.5" />
                      GitHub
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                  )}
                  {hasLinkedin && (
                    <a
                      href={member.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 min-h-[38px] text-xs font-medium text-stone-700 bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100 hover:text-stone-900 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Linkedin className="w-3.5 h-3.5" />
                      LinkedIn
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <div className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-600">
        <div>
          <span className="font-semibold text-stone-900">{TEAM_INFO.teamName}</span> built{' '}
          {TEAM_INFO.projectName} for people along the Jamuna and Gaibandha riverbanks, focused on
          practical erosion early warning and awareness.
        </div>
        <span className="font-mono text-stone-500 shrink-0">
          {TEAM_MEMBERS.length} Developers
        </span>
      </div>
    </section>
  );
}
