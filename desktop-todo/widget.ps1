param([string]$Node, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()

$local = if ($env:WORKBENCH_TODO_HOME) { $env:WORKBENCH_TODO_HOME } else { Join-Path $env:LOCALAPPDATA 'ResearchWorkbenchTodo' }
$tokenFile = Join-Path $local 'pairing-token'
$port = if ($env:WORKBENCH_TODO_PORT) { $env:WORKBENCH_TODO_PORT } else { '8739' }
$official = 'https://kriszhangyu.github.io/research-workbench/#todo'
$mutex = [Threading.Mutex]::new($false, "Local\ResearchWorkbenchTodo-$port")
if (-not $mutex.WaitOne(0)) { $mutex.Dispose(); return }
$child = $null
function Invoke-Todo([string]$Path, $Payload = $null) {
    $headers = @{ Authorization = 'Bearer ' + [IO.File]::ReadAllText($tokenFile).Trim() }
    $request = @{ Uri = "http://127.0.0.1:$port$Path"; Headers = $headers; TimeoutSec = 2; ErrorAction = 'Stop' }
    if ($null -ne $Payload) {
        $request.Method = 'Post'; $request.ContentType = 'application/json; charset=utf-8'
        $request.Body = [Text.Encoding]::UTF8.GetBytes(($Payload | ConvertTo-Json -Depth 8 -Compress))
    }
    Invoke-RestMethod @request
}
try {
    try { $null = Invoke-Todo '/state' }
    catch {
        $child = Start-Process -FilePath $Node -ArgumentList ('"' + (Join-Path $PSScriptRoot 'bridge.mjs') + '"') -WindowStyle Hidden -PassThru
        for ($i = 0; $i -lt 25; $i++) {
            Start-Sleep -Milliseconds 180
            try { $null = Invoke-Todo '/state'; break } catch { if ($i -eq 24) { throw } }
        }
    }

    $font = [Drawing.Font]::new('Microsoft YaHei UI', 9)
    $ink = [Drawing.ColorTranslator]::FromHtml('#222a35')
    $surface = [Drawing.ColorTranslator]::FromHtml('#f8fafc')
    $labels = @('重要紧急', '重要不紧急', '紧急不重要', '不重要不紧急')
    $keys = @('urgentImportant','important','urgent','neither')
    $colors = @('#9d3b4a','#88551a','#2f587d','#36705d')
    $area = { [Windows.Forms.Screen]::PrimaryScreen.WorkingArea }
    $script:selected = -1
    $script:state = Invoke-Todo '/state'

    function New-ToolButton([string]$Text, [int]$X, [int]$Y, [int]$W, [int]$H) {
        $b = [Windows.Forms.Button]::new()
        $b.SetBounds($X,$Y,$W,$H); $b.Text = $Text; $b.FlatStyle = 'Flat'; $b.FlatAppearance.BorderSize = 0
        $b.Font = $font; $b.ForeColor = $ink; $b.BackColor = $surface; $b.Cursor = [Windows.Forms.Cursors]::Hand
        return $b
    }
    function New-EdgeForm([int]$width,[int]$height) {
        $f = [Windows.Forms.Form]::new(); $f.Font = $font; $f.ForeColor = $ink; $f.BackColor = $surface
        $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.ShowInTaskbar = $false; $f.TopMost = $true
        $f.ClientSize = [Drawing.Size]::new($width,$height); $f.Opacity = $script:state.preferences.opacity / 100.0
        return $f
    }

    $edge = New-EdgeForm 112 165
    $panel = New-EdgeForm 346 414
    $edge.Text = '科研工作台 Todo 标签'; $panel.Text = '科研工作台 Todo'
    $script:pinned = $false
    $panel.Add_Deactivate({ if(-not $script:pinned){$panel.Hide(); $script:selected = -1} })
    $tabButtons = @()
    $tip = [Windows.Forms.ToolTip]::new()
    for ($i=0; $i -lt 4; $i++) {
        $tab = New-ToolButton $labels[$i] 0 ($i*33) 112 32
        $tab.Tag = $i; $tab.ForeColor = [Drawing.ColorTranslator]::FromHtml($colors[$i]); $tab.TextAlign = 'MiddleLeft'
        $tab.Add_Click({ param($sender,$evt) if ($panel.Visible -and $script:selected -eq $sender.Tag) { $panel.Hide(); $script:selected=-1 } else { $script:selected=[int]$sender.Tag; Update-Panel; Set-Placement; $panel.Show(); $panel.Activate() } })
        $edge.Controls.Add($tab); $tabButtons += $tab
    }
    $hideButton = New-ToolButton '隐藏标签  ›' 0 132 112 32
    $hideButton.Add_Click({ Set-Visibility $true }); $edge.Controls.Add($hideButton)
    $tip.SetToolTip($hideButton,'从任务栏通知区恢复四个标签')

    $heading = [Windows.Forms.Label]::new(); $heading.SetBounds(13,10,235,29); $heading.Font = [Drawing.Font]::new('Microsoft YaHei UI',11,[Drawing.FontStyle]::Bold)
    $status = [Windows.Forms.Label]::new(); $status.SetBounds(13,382,320,22); $status.ForeColor = [Drawing.ColorTranslator]::FromHtml('#526275')
    $list = [Windows.Forms.ListView]::new(); $list.SetBounds(11,44,324,273); $list.View = 'Details'; $list.HeaderStyle = 'None'
    $list.FullRowSelect = $true; $list.MultiSelect = $false; $list.HideSelection = $false; $list.BorderStyle = 'FixedSingle'
    $null = $list.Columns.Add('任务',305)
    $details = [Windows.Forms.Label]::new(); $details.SetBounds(13,322,320,24); $details.AutoEllipsis = $true
    $list.Add_SelectedIndexChanged({ if ($list.SelectedItems.Count) { $t=$list.SelectedItems[0].Tag; $details.Text = $(if($t.endAt){'截止 ' + $t.endAt.Replace('T',' ')}else{'无截止时间'}) + $(if($t.remind){'  ·  提醒开启'}else{'  ·  提醒关闭'}) } else { $details.Text = '' } })
    $close = New-ToolButton '×' 307 5 34 32; $close.Add_Click({ $panel.Hide(); $script:selected=-1 }); $tip.SetToolTip($close,'收起清单')
    $pin = New-ToolButton '固定' 253 5 51 32
    $pin.Add_Click({$script:pinned=-not $script:pinned;$pin.Text=if($script:pinned){'取消固定'}else{'固定'}})
    $new = New-ToolButton '＋ 新增' 10 348 66 31
    $complete = New-ToolButton '✓ 完成' 78 348 67 31
    $progress = New-ToolButton '进度' 148 348 56 31
    $remind = New-ToolButton '提醒' 206 348 55 31
    $open = New-ToolButton '↗ 网页' 263 348 72 31
    $panel.Controls.AddRange(@($heading,$list,$details,$status,$pin,$close,$new,$complete,$progress,$remind,$open))

    function Set-Placement {
        $bounds = & $area
        $top = $bounds.Top + [Math]::Max(4, [int](($bounds.Height-$edge.Height)/2))
        $edge.Location = [Drawing.Point]::new(($bounds.Right-$edge.Width),$top)
        $panel.Location = [Drawing.Point]::new(($bounds.Right-$edge.Width-$panel.Width-5),[Math]::Max($bounds.Top,[Math]::Min($top,$bounds.Bottom-$panel.Height)))
    }
    function Alert([string]$Message) { [Windows.Forms.MessageBox]::Show($Message,'桌面 Todo','OK','Information') | Out-Null }
    function Set-Visibility([bool]$Hidden) {
        try { $script:state.preferences = Invoke-Todo '/preferences' @{hidden=$Hidden}; Refresh-Layout } catch { Alert $_.Exception.Message }
    }
    function Open-Todo { Start-Process $official }
    function Edit-Value([string]$Title,[string]$Initial='', [switch]$Numeric) {
        $box = [Windows.Forms.Form]::new(); $box.Font = $font; $box.ClientSize = [Drawing.Size]::new(310,108); $box.Text=$Title
        $box.TopMost=$true; $box.StartPosition='CenterScreen'; $box.FormBorderStyle='FixedDialog'; $box.MaximizeBox=$false; $box.MinimizeBox=$false; $box.ShowInTaskbar=$false
        if($Numeric){$inputBox=[Windows.Forms.NumericUpDown]::new(); $inputBox.Minimum=0; $inputBox.Maximum=100; $inputBox.Value=[decimal]$Initial}
        else{$inputBox=[Windows.Forms.TextBox]::new(); $inputBox.Text=$Initial; $inputBox.MaxLength=120}
        $inputBox.SetBounds(13,18,282,26)
        $ok=New-ToolButton '确认' 144 60 71 31; $ok.DialogResult='OK'; $box.AcceptButton=$ok
        $cancel=New-ToolButton '取消' 223 60 71 31; $cancel.DialogResult='Cancel'; $box.CancelButton=$cancel
        $box.Controls.AddRange(@($inputBox,$ok,$cancel))
        try { if($box.ShowDialog() -eq 'OK'){if($Numeric){return [int]$inputBox.Value}; return $inputBox.Text.Trim()} }
        finally { $box.Dispose() }
    }
    function Update-Panel {
        if ($script:selected -lt 0) { return }
        $which = $script:selected
        $heading.Text = $labels[$which]
        $heading.ForeColor = [Drawing.ColorTranslator]::FromHtml($colors[$which])
        $status.Text = if(-not $script:state.linked){'尚未同步个人待办'}elseif($script:state.pending){"待同步 $($script:state.pending) 项"}else{'已连接本机待办'}
        $new.Enabled = $script:state.linked
        $selectedId = if($list.SelectedItems.Count){$list.SelectedItems[0].Tag.id}else{''}
        $list.BeginUpdate(); $list.Items.Clear()
        foreach($item in ($script:state.tasks | Where-Object { $_.quadrant -eq $keys[$which] -and -not $_.completed -and -not $_.pendingComplete } | Sort-Object @{Expression='priority';Descending=$true},@{Expression={if($_.endAt){$_.endAt}else{'9999'}}})) {
            $bar = if($item.showProgress){'  ' + ('■' * [Math]::Floor($item.progress/10)) + ('□' * (10-[Math]::Floor($item.progress/10))) + " $($item.progress)%"}else{''}
            $row = [Windows.Forms.ListViewItem]::new(('★' * $item.priority) + '  ' + $item.title + $bar); $row.Tag = $item
            $null = $list.Items.Add($row); if($item.id -eq $selectedId){$row.Selected=$true}
        }
        $list.EndUpdate()
    }
    function Refresh-Layout {
        Set-Placement
        $edge.Opacity = $script:state.preferences.opacity / 100.0
        $panel.Opacity = 1
        if($script:state.preferences.hidden){$panel.Hide(); $edge.Hide(); $script:selected=-1}elseif(-not $edge.Visible){$edge.Show()}
        if($menuToggle){$menuToggle.Text = if($script:state.preferences.hidden){'显示四个标签'}else{'隐藏四个标签'}}
        if($menuReminder){$menuReminder.Checked = $script:state.preferences.reminders}
        for($j=0;$j -lt 4;$j++) {
            $count=@($script:state.tasks | Where-Object {$_.quadrant -eq $keys[$j] -and -not $_.completed -and -not $_.pendingComplete}).Count
            $tabButtons[$j].Text = "$($labels[$j]) $count"
        }
        if($panel.Visible){Update-Panel}
    }
    function Queue-Change($Payload) { try { $null=Invoke-Todo '/queue' $Payload; $script:state=Invoke-Todo '/state'; Refresh-Layout } catch { Alert $_.Exception.Message } }
    $new.Add_Click({ $group=$script:selected; $title=Edit-Value '新增待办'; if($title -and $group -ge 0){Queue-Change @{kind='add'; fields=@{title=$title; quadrant=$keys[$group]}}} })
    $complete.Add_Click({ if($list.SelectedItems.Count){Queue-Change @{kind='complete';task=$list.SelectedItems[0].Tag.id}} })
    $progress.Add_Click({ if($list.SelectedItems.Count){$task=$list.SelectedItems[0].Tag; $number=Edit-Value '更新任务进度 (%)' $task.progress -Numeric; if($null -ne $number){Queue-Change @{kind='progress';task=$task.id;value=$number}}} })
    $remind.Add_Click({ if($list.SelectedItems.Count){$task=$list.SelectedItems[0].Tag; Queue-Change @{kind='remind';task=$task.id;value=(-not $task.remind)}} })
    $open.Add_Click({ Open-Todo })

    $tray = [Windows.Forms.NotifyIcon]::new(); $tray.Icon=[Drawing.SystemIcons]::Information; $tray.Text='科研工作台 Todo'; $tray.Visible=$true
    $menu = [Windows.Forms.ContextMenuStrip]::new(); $tray.ContextMenuStrip=$menu
    $menuToggle = $menu.Items.Add('隐藏四个标签'); $menuToggle.Add_Click({ Set-Visibility (-not $script:state.preferences.hidden) })
    $opacity = $menu.Items.Add('标签不透明度…'); $opacity.Add_Click({
        $choice=[Windows.Forms.Form]::new(); $choice.Text='标签不透明度'; $choice.TopMost=$true; $choice.ShowInTaskbar=$false; $choice.StartPosition='CenterScreen'; $choice.FormBorderStyle='FixedDialog'; $choice.ClientSize=[Drawing.Size]::new(310,110)
        $slider=[Windows.Forms.TrackBar]::new(); $slider.SetBounds(12,9,286,42); $slider.Minimum=30;$slider.Maximum=100;$slider.TickFrequency=10;$slider.Value=[int]$script:state.preferences.opacity
        $original=$edge.Opacity; $slider.Add_ValueChanged({param($sender,$evt)$edge.Opacity=$sender.Value/100.0})
        $apply=New-ToolButton '保存' 149 60 68 29; $apply.DialogResult='OK'; $choice.AcceptButton=$apply
        $cancel=New-ToolButton '取消' 222 60 68 29; $cancel.DialogResult='Cancel'; $choice.CancelButton=$cancel
        $choice.Controls.AddRange(@($slider,$apply,$cancel))
        try{if($choice.ShowDialog() -eq 'OK'){$script:state.preferences=Invoke-Todo '/preferences' @{opacity=$slider.Value}}}catch{Alert $_.Exception.Message}finally{$choice.Dispose();$edge.Opacity=$original;Refresh-Layout}
    })
    $menuReminder=$menu.Items.Add('截止前 30 分钟提醒'); $menuReminder.Add_Click({try{$script:state.preferences=Invoke-Todo '/preferences' @{reminders=(-not $script:state.preferences.reminders)};Refresh-Layout}catch{Alert $_.Exception.Message}})
    $menuDraft=$menu.Items.Add('WorkBuddy 待确认草稿'); $menuDraft.Add_Click({
        try { $draft=(Invoke-Todo '/state').drafts | Select-Object -First 1
            if(-not $draft){Alert '暂无待确认草稿。';return}
            $text=$draft.fields.title+"`n"+$labels[[Array]::IndexOf($keys,$draft.fields.quadrant)]+"`n截止："+$draft.fields.endAt+"`n"+$draft.fields.note
            $result=[Windows.Forms.MessageBox]::Show($text+"`n`n是否将这条草稿加入待办？",'WorkBuddy 草稿','YesNoCancel','Question')
            if($result -ne 'Cancel'){$null=Invoke-Todo '/resolve-draft' @{id=$draft.id;accept=($result -eq 'Yes')}}
        } catch { Alert $_.Exception.Message }
    })
    $pair=$menu.Items.Add('复制本机配对码'); $pair.Add_Click({[Windows.Forms.Clipboard]::SetText([IO.File]::ReadAllText($tokenFile).Trim())})
    $openMenu=$menu.Items.Add('打开原科研工作台'); $openMenu.Add_Click({Open-Todo})
    $quit=$menu.Items.Add('退出桌面 Todo'); $quit.Add_Click({[Windows.Forms.Application]::ExitThread()})
    $tray.Add_DoubleClick({Set-Visibility (-not $script:state.preferences.hidden)})
    $tray.Add_BalloonTipClicked({Open-Todo})
    $timer=[Windows.Forms.Timer]::new(); $timer.Interval=3000; $script:lastState=''; $script:alertQueue=[Collections.Generic.Queue[object]]::new(); $script:nextAlert=[DateTime]::MinValue
    $timer.Add_Tick({
        try {
            $stateNext=Invoke-Todo '/state'; $serialized=$stateNext | ConvertTo-Json -Depth 10 -Compress
            if($serialized -cne $script:lastState){$script:lastState=$serialized;$script:state=$stateNext;Refresh-Layout}
            foreach($task in (Invoke-Todo '/notices' @{}).notices){$script:alertQueue.Enqueue($task)}
            if($script:alertQueue.Count -and [DateTime]::Now -ge $script:nextAlert){
                $task=$script:alertQueue.Dequeue()
                if($script:state.preferences.reminders -and ($script:state.tasks | Where-Object {$_.id -eq $task.id -and $_.endAt -eq $task.endAt -and $_.remind -and -not $_.completed -and -not $_.pendingComplete})){
                    $tray.ShowBalloonTip(6500,'Todo 即将截止',($task.title+'  ·  '+$task.endAt.Replace('T',' ')),'Warning');$script:nextAlert=[DateTime]::Now.AddSeconds(8)
                }
            }
        } catch { $status.Text='本机服务暂不可用' }
    })
    Refresh-Layout
    if($SelfTest){
        $preview=$edge.Visible; Set-Visibility $true; $hidden=-not $edge.Visible; Set-Visibility $false
        $script:state.preferences=Invoke-Todo '/preferences' @{opacity=55}; Refresh-Layout
        if(-not ($preview -and $hidden -and $edge.Visible -and [Math]::Abs($edge.Opacity-0.55) -lt 0.02)){throw 'Widget visibility or opacity test failed.'}
        'Windows widget visibility, restoration, and opacity passed.'
    } else { $timer.Start(); [Windows.Forms.Application]::Run() }
} catch {
    if($SelfTest){throw}
    [Windows.Forms.MessageBox]::Show($_.Exception.Message,'科研工作台桌面 Todo','OK','Error') | Out-Null
} finally {
    if($timer){$timer.Dispose()}; if($tray){$tray.Visible=$false;$tray.Dispose()}; if($edge){$edge.Dispose()}; if($panel){$panel.Dispose()}
    if($child -and -not $child.HasExited){$child.Kill()}
    $mutex.ReleaseMutex(); $mutex.Dispose()
}
