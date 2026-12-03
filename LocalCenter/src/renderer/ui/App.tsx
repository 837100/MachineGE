import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type {
  DatabaseSettings,
  Member,
  MemberInput,
  PublicDatabaseSettings
} from "../../shared/types";

type Screen = "checkin" | "members";
type Notice = { kind: "success" | "error"; text: string } | null;

const today = new Date();
const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
  2,
  "0"
)}-${String(today.getDate()).padStart(2, "0")}`;

function App(): React.JSX.Element {
  const [settings, setSettings] = useState<PublicDatabaseSettings | null>(null);
  const [connected, setConnected] = useState(false);
  const [databaseError, setDatabaseError] = useState("");
  const [screen, setScreen] = useState<Screen>("checkin");
  const [number, setNumber] = useState("");
  const [lookupMessage, setLookupMessage] = useState<{
    kind: "welcome" | "expired" | "scheduled" | "not-found";
    text: string;
  } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [editing, setEditing] = useState<Member | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const refreshMembers = useCallback(async () => {
    const rows = await window.localCenter.listMembers(search);
    setMembers(rows);
  }, [search]);

  useEffect(() => {
    void window.localCenter
      .getSettings()
      .then(async (saved) => {
        setSettings(saved);
        if (saved.database) {
          try {
            await window.localCenter.connect({
              ...saved,
              password: ""
            });
            setConnected(true);
          } catch (error) {
            setDatabaseError(errorMessage(error));
          }
        }
      })
      .catch((error) => setDatabaseError(errorMessage(error)));
  }, []);

  useEffect(() => {
    if (connected) {
      void refreshMembers().catch((error) => setNotice({ kind: "error", text: errorMessage(error) }));
    }
  }, [connected, refreshMembers]);

  const activeCount = useMemo(
    () => members.filter((member) => member.active).length,
    [members]
  );

  async function connect(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: DatabaseSettings = {
      host: String(form.get("host") ?? ""),
      port: Number(form.get("port")),
      database: String(form.get("database") ?? ""),
      user: String(form.get("user") ?? ""),
      password: String(form.get("password") ?? "")
    };
    setBusy(true);
    setDatabaseError("");
    try {
      await window.localCenter.connect(input);
      const { password: _password, ...publicValues } = input;
      setSettings({
        ...publicValues,
        hasSavedPassword: Boolean(input.password || settings?.hasSavedPassword)
      });
      setConnected(true);
    } catch (error) {
      setDatabaseError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function lookup(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!/^\d{4}$/.test(number)) {
      setLookupMessage({ kind: "not-found", text: "회원번호 4자리를 입력해 주세요." });
      return;
    }
    try {
      const result = await window.localCenter.lookup(number);
      if (!result.found) {
        setLookupMessage({
          kind: "not-found",
          text: "일치하는 회원번호가 없습니다. 다시 입력해 주세요."
        });
      } else if (result.scheduled) {
        setLookupMessage({
          kind: "scheduled",
          text: `${result.name} 회원님, 이용권은 ${result.startsOn}부터 시작됩니다.`
        });
      } else if (!result.active) {
        setLookupMessage({
          kind: "expired",
          text: `${result.name} 회원님, 회원권이 만료되었습니다. 데스크에 문의해 주세요.`
        });
      } else {
        const already = result.alreadyCheckedInToday ? " 오늘 이미 출석 확인되었습니다." : "";
        setLookupMessage({
          kind: "welcome",
          text: `환영합니다 ${result.name} 회원님. ${result.remainingDays}일 남았습니다.${already}`
        });
        void refreshMembers().catch((error) =>
          setNotice({ kind: "error", text: errorMessage(error) })
        );
      }
    } catch (error) {
      setLookupMessage({ kind: "not-found", text: errorMessage(error) });
    }
  }

  function startNewMember(): void {
    setEditing(null);
    setShowForm(true);
    setNotice(null);
  }

  function startEdit(member: Member): void {
    setEditing(member);
    setShowForm(true);
    setNotice(null);
  }

  async function saveMember(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: MemberInput = {
      ...(editing ? { id: editing.id } : {}),
      memberNumber: String(form.get("memberNumber") ?? ""),
      name: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      startsOn: String(form.get("startsOn") ?? ""),
      expiresOn: String(form.get("expiresOn") ?? "")
    };
    try {
      await window.localCenter.saveMember(input);
      setShowForm(false);
      setEditing(null);
      setNotice({ kind: "success", text: editing ? "회원 정보를 수정했습니다." : "회원을 등록했습니다." });
      await refreshMembers();
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error) });
    }
  }

  async function deleteMember(member: Member): Promise<void> {
    if (!window.confirm(`${member.name} 회원의 정보를 삭제할까요? 출석 기록도 함께 삭제됩니다.`)) {
      return;
    }
    try {
      await window.localCenter.deleteMember(member.id);
      setNotice({ kind: "success", text: "회원을 삭제했습니다." });
      await refreshMembers();
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error) });
    }
  }

  if (!connected) {
    return (
      <main className="setup-shell">
        <section className="setup-card">
          <div className="brand-mark">LC</div>
          <p className="eyebrow">LOCAL FITNESS MANAGEMENT</p>
          <h1>LocalCenter 시작하기</h1>
          <p className="muted">
            이 컴퓨터에서 실행 중인 PostgreSQL 데이터베이스에 연결하세요.
            회원 정보는 인터넷으로 전송되지 않습니다.
          </p>
          <form className="settings-form" onSubmit={connect}>
            <label>
              호스트
              <input name="host" defaultValue={settings?.host ?? "127.0.0.1"} required />
            </label>
            <div className="form-grid">
              <label>
                포트
                <input name="port" type="number" min="1" max="65535" defaultValue={settings?.port ?? 5432} required />
              </label>
              <label>
                데이터베이스
                <input name="database" defaultValue={settings?.database ?? "localcenter"} required />
              </label>
            </div>
            <label>
              PostgreSQL 사용자
              <input name="user" defaultValue={settings?.user ?? "localcenter_app"} required />
            </label>
            <label>
              비밀번호
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder={settings?.hasSavedPassword ? "저장된 비밀번호 사용" : "비밀번호 입력"}
              />
            </label>
            {databaseError && <p className="inline-error" role="alert">{databaseError}</p>}
            <button className="button button-primary full-width" type="submit" disabled={busy}>
              {busy ? "연결 중..." : "로컬 데이터베이스 연결"}
            </button>
          </form>
          <p className="footnote">보안상 127.0.0.1, localhost, ::1 연결만 허용합니다.</p>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">LC</div>
          <div><strong>LocalCenter</strong><span>FITNESS DESK</span></div>
        </div>
        <div className="side-label">운영</div>
        <button className={`nav-item ${screen === "checkin" ? "selected" : ""}`} onClick={() => setScreen("checkin")}>
          <span className="nav-icon">⌂</span> 출석 확인
        </button>
        <button className={`nav-item ${screen === "members" ? "selected" : ""}`} onClick={() => setScreen("members")}>
          <span className="nav-icon">♙</span> 회원 관리
        </button>
        <div className="sidebar-bottom">
          <div className="connection-indicator"><i /> 데이터베이스 연결됨</div>
          <span>로컬 저장 · PostgreSQL</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <p className="eyebrow">FITNESS CENTER</p>
            <h1>{screen === "checkin" ? "회원 출석 확인" : "회원 관리"}</h1>
          </div>
          <div className="today-chip"><span className="today-dot" />{todayText}</div>
        </header>

        {screen === "checkin" ? (
          <section className="checkin-layout">
            <div className="checkin-card">
              <div className="checkin-symbol">✓</div>
              <p className="eyebrow">MEMBER CHECK-IN</p>
              <h2>회원번호를 입력해 주세요</h2>
              <p className="muted">회원번호 4자리를 입력하고 확인 버튼을 눌러주세요.</p>
              <form onSubmit={lookup}>
                <label className="sr-only" htmlFor="member-number">회원번호 4자리</label>
                <input
                  id="member-number"
                  className="number-input"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={number}
                  onChange={(event) => {
                    setNumber(event.target.value.replace(/\D/g, "").slice(0, 4));
                    setLookupMessage(null);
                  }}
                  placeholder="0000"
                  aria-describedby="lookup-message"
                  autoFocus
                />
                <button className="button button-primary full-width checkin-button" type="submit">
                  입력 완료
                </button>
              </form>
              <div
                id="lookup-message"
                className={`lookup-result ${lookupMessage ? `result-${lookupMessage.kind}` : ""}`}
                role="status"
                aria-live="polite"
              >
                {lookupMessage ? (
                  <>
                    <span className="result-symbol">
                      {lookupMessage.kind === "welcome" ? "✓" : lookupMessage.kind === "expired" || lookupMessage.kind === "scheduled" ? "!" : "↻"}
                    </span>
                    <span>{lookupMessage.text}</span>
                  </>
                ) : (
                  <span className="result-placeholder">입력 결과가 여기에 표시됩니다.</span>
                )}
              </div>
            </div>
            <div className="summary-card">
              <div>
                <p className="eyebrow">MEMBERS OVERVIEW</p>
                <h3>회원 현황</h3>
              </div>
              <div className="summary-count">{activeCount}<span>명</span></div>
              <p className="muted">검색된 회원 중 이용 가능한 회원</p>
              <button className="text-button" onClick={() => setScreen("members")}>회원 목록 보기 <span>→</span></button>
            </div>
          </section>
        ) : (
          <section className="members-panel">
            <div className="panel-toolbar">
              <div>
                <h2>회원 목록</h2>
                <p className="muted">회원 정보와 이용권 기간을 관리합니다.</p>
              </div>
              <button className="button button-primary" onClick={startNewMember}>＋ 회원 등록</button>
            </div>
            {notice && <div className={`notice notice-${notice.kind}`} role="status">{notice.text}</div>}
            <div className="search-wrap">
              <span>⌕</span>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="이름, 회원번호, 연락처 검색" aria-label="회원 검색" />
              <span className="member-count">{members.length}명</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>회원</th><th>회원번호</th><th>연락처</th><th>이용권 기간</th><th>잔여일</th><th>상태</th><th><span className="sr-only">관리</span></th></tr></thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id}>
                      <td><strong>{member.name}</strong></td>
                      <td><span className="code-pill">{member.memberNumber}</span></td>
                      <td>{member.phone || "—"}</td>
                      <td>{member.startsOn} ~ {member.expiresOn}</td>
                      <td>{member.active ? `${member.remainingDays}일` : "만료"}</td>
                      <td><span className={`status-pill ${member.active ? "status-active" : member.scheduled ? "status-scheduled" : "status-expired"}`}>{member.active ? "이용 중" : member.scheduled ? "시작 전" : "만료"}</span></td>
                      <td className="row-actions">
                        <button className="icon-button" aria-label={`${member.name} 수정`} onClick={() => startEdit(member)}>수정</button>
                        <button className="icon-button danger-text" aria-label={`${member.name} 삭제`} onClick={() => void deleteMember(member)}>삭제</button>
                      </td>
                    </tr>
                  ))}
                  {members.length === 0 && <tr><td className="empty-row" colSpan={7}>회원 정보가 없습니다. 회원을 등록해 주세요.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {showForm && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowForm(false);
        }}>
          <section className="member-modal" role="dialog" aria-modal="true" aria-labelledby="member-form-title">
            <div className="modal-header">
              <div><p className="eyebrow">MEMBER PROFILE</p><h2 id="member-form-title">{editing ? "회원 정보 수정" : "회원 등록"}</h2></div>
              <button className="close-button" onClick={() => setShowForm(false)} aria-label="닫기">×</button>
            </div>
            <form className="member-form" onSubmit={saveMember}>
              <label>회원번호 <span className="field-note">숫자 4자리</span>
                <input name="memberNumber" defaultValue={editing?.memberNumber ?? ""} maxLength={4} inputMode="numeric" pattern="[0-9]{4}" required />
              </label>
              <label>이름
                <input name="name" defaultValue={editing?.name ?? ""} maxLength={100} required />
              </label>
              <label>연락처
                <input name="phone" defaultValue={editing?.phone ?? ""} maxLength={30} type="tel" />
              </label>
              <div className="form-grid">
                <label>이용 시작일
                  <input name="startsOn" type="date" defaultValue={editing?.startsOn ?? todayText} required />
                </label>
                <label>이용 종료일
                  <input name="expiresOn" type="date" defaultValue={editing?.expiresOn ?? ""} required />
                </label>
              </div>
              <div className="modal-actions">
                <button className="button button-secondary" type="button" onClick={() => setShowForm(false)}>취소</button>
                <button className="button button-primary" type="submit">{editing ? "변경 저장" : "회원 등록"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "처리 중 오류가 발생했습니다.";
}

export { App };
