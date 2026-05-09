import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import { expect, test } from '../fixtures/pam'
import { SftpFileManagerPage, WorkbenchPage } from '../pages/PamApp'

test('SFTP 文件管理支持新增、上传、下载、重命名、单选、多选和删除', async ({
  page,
  bindQaSshAsset,
  consoleErrors,
}, testInfo) => {
  await bindQaSshAsset()

  const token = Date.now()
  const createdFileName = `pw-created-${token}.txt`
  const renamedFileName = `pw-renamed-${token}.txt`
  const createdFolderName = `pw-folder-${token}`
  const uploadFileName = `pw-upload-${token}.txt`
  const uploadContent = `uploaded from playwright ${token}`
  const uploadFilePath = testInfo.outputPath('uploads', uploadFileName)
  await mkdir(dirname(uploadFilePath), { recursive: true })
  await writeFile(uploadFilePath, uploadContent)

  const workbench = new WorkbenchPage(page)
  await workbench.goto()
  await workbench.open()
  await workbench.openSftpForQaAsset()

  const fileManager = new SftpFileManagerPage(page)
  const fileManagerRegion = page.getByTestId('sftp-file-manager')
  for (const name of [
    '单选',
    '多选',
    '刷新',
    '上传文件',
    '下载选中文件',
    '新增文件',
    '新建文件夹',
    '重命名',
    '删除',
  ]) {
    await expect(fileManagerRegion.getByRole('button', { name, exact: true })).toBeVisible()
  }

  await fileManager.createFile(createdFileName, `created from playwright ${token}`)
  await page.getByRole('row', { name: `${createdFileName} 文件`, exact: false }).click()
  await fileManager.renameSelected(renamedFileName)
  await expect(page.getByRole('row', { name: renamedFileName, exact: false })).toBeVisible()

  await fileManager.createFolder(createdFolderName)
  await expect(page.getByRole('row', { name: `${createdFolderName} 目录`, exact: false })).toBeVisible()

  await fileManager.uploadFile(uploadFilePath, uploadFileName)
  await page.getByRole('row', { name: `${uploadFileName} 文件`, exact: false }).click()
  await fileManager.downloadSelected(uploadContent)

  await fileManager.deleteByNames([uploadFileName, renamedFileName, createdFolderName])
  await expect(page.getByRole('row', { name: uploadFileName, exact: false })).toHaveCount(0)
  await expect(page.getByRole('row', { name: renamedFileName, exact: false })).toHaveCount(0)
  await expect(page.getByRole('row', { name: createdFolderName, exact: false })).toHaveCount(0)

  await page.screenshot({ path: testInfo.outputPath('sftp-crud.png'), fullPage: false })
  expect(consoleErrors).toEqual([])
})
