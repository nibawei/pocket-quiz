export function FormatView() {
  return (
    <div className="card">
      <div className="format-box open">
        <div className="format-body" style={{ display: "block", border: "none", padding: 0 }}>
          <p style={{ color: "var(--ink)", fontSize: "var(--font-body)", fontWeight: 600, marginTop: 0 }}>
            支持文件 / 文本
          </p>
          <p>TXT / Markdown / Word(.docx) / PDF / JSON。Word 与 PDF 需在联网时首次加载解析组件（TXT/MD/JSON 始终可用）。</p>
          <p>也可在首页点「输入文本」直接粘贴，文本格式与下方的 TXT / Markdown 写法一致。</p>

          <p style={{ color: "var(--ink)", fontSize: "var(--font-body)", fontWeight: 600 }}>
            文本写法（每题之间空一行）
          </p>
          <pre>{`1.[选择题] 函数 f(x)=x²+1，f(2)=？
A.3  B.4  C.5  D.6
答案：C
解析：代入 x=2 得 5

2.[判断题] 1+1=2 是否正确？
答案：对

3.[解答题] 解方程 2x+3=7
答案：x=2
解析：移项得 2x=4`}</pre>
          <p>
            类型标签 <b>[选择题]/[单选题]/[判断题]/[解答题]/[填空题]</b> 可省略：有 A-D
            选项→选择题；答案为 对/错/正确/错误/√/×→判断题；其余→解答题。
          </p>

          <p style={{ color: "var(--ink)", fontSize: "var(--font-body)", fontWeight: 600 }}>JSON 写法</p>
          <pre>{`{"title":"第一章小测","questions":[
  {"type":"choice","stem":"题干","options":["A.3","B.4"],"answer":"B","explain":"解析"},
  {"type":"judge","stem":"题干","answer":"对"},
  {"type":"essay","stem":"题干","answer":"答案"}
]}`}</pre>
          <p>type 可取 choice / judge / essay。</p>

          <p style={{ color: "var(--ink)", fontSize: "var(--font-body)", fontWeight: 600 }}>
            错题导出 ↔ 手机APP
          </p>
          <p>
            做题做错的题会自动汇集到「错题本」，点「导出给手机APP」得到 JSON
            文件。在手机 APP 中进入「我的 → 导入数据」，选择该文件即可合并进 APP
            错题本（按 id 去重，不覆盖已有题）。
          </p>
        </div>
      </div>
    </div>
  );
}
