#!/usr/bin/env ruby
# frozen_string_literal: true

require 'fileutils'
require 'xcodeproj'

ROOT = File.expand_path('..', __dir__)
NATIVE_DIR = File.join(ROOT, 'native')
IOS_APP_ROOT = File.join(ROOT, 'ios', 'App')
PROJECT_PATH = File.join(IOS_APP_ROOT, 'App.xcodeproj')

abort("Xcode project not found at #{PROJECT_PATH}. Run `npx cap add ios` first.") unless Dir.exist?(PROJECT_PATH)

BUNDLE_ID = ENV.fetch('IOS_BUNDLE_ID', 'dev.aggre.littlebylittle')
APP_GROUP_ID = ENV.fetch('IOS_APP_GROUP_ID', "group.#{BUNDLE_ID}")
WIDGET_BUNDLE_ID = ENV.fetch('IOS_WIDGET_BUNDLE_ID', "#{BUNDLE_ID}.LittleWidgetExtension")
TEAM_ID = ENV['IOS_TEAM_ID'].to_s.strip
MARKETING_VERSION = ENV.fetch('IOS_MARKETING_VERSION', '2.0.0')
BUILD_NUMBER = ENV.fetch('IOS_BUILD_NUMBER', '1')

def render_template(src, dst)
  FileUtils.mkdir_p(File.dirname(dst))
  content = File.read(src)
  content = content.gsub('group.dev.aggre.littlebylittle', APP_GROUP_ID)
  content = content.gsub('$(AppIdentifierPrefix)dev.aggre.littlebylittle', "$(AppIdentifierPrefix)#{BUNDLE_ID}")
  File.write(dst, content)
end

def copy_file(src, dst)
  FileUtils.mkdir_p(File.dirname(dst))
  FileUtils.cp(src, dst)
end

# 1. Copy native Swift sources, Info.plist, and entitlements into ios/App/
copy_file(File.join(NATIVE_DIR, 'App', 'App.swift'), File.join(IOS_APP_ROOT, 'App', 'App.swift'))
copy_file(File.join(NATIVE_DIR, 'App', 'CapacitorView.swift'), File.join(IOS_APP_ROOT, 'App', 'CapacitorView.swift'))
copy_file(File.join(NATIVE_DIR, 'App', 'LittleViewController.swift'), File.join(IOS_APP_ROOT, 'App', 'LittleViewController.swift'))
copy_file(File.join(NATIVE_DIR, 'App', 'WidgetBridgePlugin.swift'), File.join(IOS_APP_ROOT, 'App', 'WidgetBridgePlugin.swift'))
copy_file(File.join(NATIVE_DIR, 'Shared', 'SharedWidgetStore.swift'), File.join(IOS_APP_ROOT, 'Shared', 'SharedWidgetStore.swift'))
copy_file(File.join(NATIVE_DIR, 'Shared', 'WidgetModels.swift'), File.join(IOS_APP_ROOT, 'Shared', 'WidgetModels.swift'))
render_template(File.join(NATIVE_DIR, 'Entitlements', 'App.entitlements'), File.join(IOS_APP_ROOT, 'App', 'App.entitlements'))

%w[WidgetProvider.swift WalletWidget.swift DayTimelineWidget.swift LittleWidgetBundle.swift].each do |file|
  copy_file(File.join(NATIVE_DIR, 'WidgetExtension', file), File.join(IOS_APP_ROOT, 'LittleWidgetExtension', file))
end
render_template(File.join(NATIVE_DIR, 'WidgetExtension', 'Info.plist'), File.join(IOS_APP_ROOT, 'LittleWidgetExtension', 'Info.plist'))
render_template(File.join(NATIVE_DIR, 'Entitlements', 'WidgetExtension.entitlements'), File.join(IOS_APP_ROOT, 'LittleWidgetExtension', 'WidgetExtension.entitlements'))

# 2. Update App/Info.plist with deep-link URL scheme and shared App Group / Keychain metadata
info_plist_path = File.join(IOS_APP_ROOT, 'App', 'Info.plist')
plist = Xcodeproj::Plist.read_from_path(info_plist_path)
plist['LittleAppGroupId'] = APP_GROUP_ID
plist['LittleKeychainAccessGroup'] = "$(AppIdentifierPrefix)#{BUNDLE_ID}"
url_types = (plist['CFBundleURLTypes'] || []).dup
has_scheme = url_types.any? { |entry| Array(entry['CFBundleURLSchemes']).include?('littlebylittle') }
unless has_scheme
  url_types << {
    'CFBundleTypeRole' => 'Editor',
    'CFBundleURLName' => BUNDLE_ID,
    'CFBundleURLSchemes' => ['littlebylittle'],
  }
end
plist['CFBundleURLTypes'] = url_types
Xcodeproj::Plist.write_to_path(plist, info_plist_path)

# 4. Update App.xcodeproj targets idempotently
project = Xcodeproj::Project.open(PROJECT_PATH)
app_target = project.targets.find { |t| t.name == 'App' }
abort('App target not found in App.xcodeproj') unless app_target

def ensure_group(parent, name, path = name)
  parent.groups.find { |g| g.name == name || g.path == path } || parent.new_group(name, path)
end

def ensure_file_ref(group, filename)
  group.files.find { |f| f.path == filename || File.basename(f.path.to_s) == filename } || group.new_file(filename)
end

def ensure_source_in_target(target, file_ref)
  already = target.source_build_phase.files_references.any? { |ref| ref.real_path == file_ref.real_path }
  target.add_file_references([file_ref]) unless already
end

app_group = project.main_group.groups.find { |g| g.name == 'App' || g.path == 'App' } || ensure_group(project.main_group, 'App')
shared_group = ensure_group(project.main_group, 'Shared')
widget_group = ensure_group(project.main_group, 'LittleWidgetExtension')

vc_ref = ensure_file_ref(app_group, 'LittleViewController.swift')
plugin_ref = ensure_file_ref(app_group, 'WidgetBridgePlugin.swift')
ensure_file_ref(app_group, 'App.entitlements')

store_ref = ensure_file_ref(shared_group, 'SharedWidgetStore.swift')
models_ref = ensure_file_ref(shared_group, 'WidgetModels.swift')

ensure_source_in_target(app_target, vc_ref)
ensure_source_in_target(app_target, plugin_ref)
ensure_source_in_target(app_target, store_ref)
ensure_source_in_target(app_target, models_ref)

app_target.build_configurations.each do |config|
  settings = config.build_settings
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = BUNDLE_ID
  settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements'
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  settings['MARKETING_VERSION'] = MARKETING_VERSION
  settings['CURRENT_PROJECT_VERSION'] = BUILD_NUMBER
  settings['DEVELOPMENT_TEAM'] = TEAM_ID unless TEAM_ID.empty?
end

# 5. Create or update LittleWidgetExtension target
widget_target = project.targets.find { |t| t.name == 'LittleWidgetExtension' }
unless widget_target
  widget_target = project.new_target(:app_extension, 'LittleWidgetExtension', :ios, '16.0')
end

widget_files = %w[WidgetProvider.swift WalletWidget.swift DayTimelineWidget.swift LittleWidgetBundle.swift].map do |file|
  ensure_file_ref(widget_group, file)
end
ensure_file_ref(widget_group, 'Info.plist')
ensure_file_ref(widget_group, 'WidgetExtension.entitlements')

([store_ref, models_ref] + widget_files).each do |ref|
  ensure_source_in_target(widget_target, ref)
end

%w[WidgetKit SwiftUI].each do |fw|
  already = widget_target.frameworks_build_phase.files_references.any? { |ref| ref.path.to_s.include?("#{fw}.framework") }
  widget_target.add_system_framework(fw) unless already
end

widget_target.build_configurations.each do |config|
  settings = config.build_settings
  settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  settings['PRODUCT_MODULE_NAME'] = 'LittleWidgetExtension'
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = WIDGET_BUNDLE_ID
  settings['INFOPLIST_FILE'] = 'LittleWidgetExtension/Info.plist'
  settings['CODE_SIGN_ENTITLEMENTS'] = 'LittleWidgetExtension/WidgetExtension.entitlements'
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  settings['SWIFT_VERSION'] = '5.0'
  settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  settings['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  settings['SKIP_INSTALL'] = 'YES'
  settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  settings['MARKETING_VERSION'] = MARKETING_VERSION
  settings['CURRENT_PROJECT_VERSION'] = BUILD_NUMBER
  settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  settings['DEVELOPMENT_TEAM'] = TEAM_ID unless TEAM_ID.empty?
end

# 6. Embed LittleWidgetExtension.appex into App target
unless app_target.dependencies.any? { |dep| dep.target == widget_target }
  app_target.add_dependency(widget_target)
end

embed_phase = app_target.copy_files_build_phases.find { |p| p.name == 'Embed App Extensions' || p.dst_subfolder_spec == '13' }
unless embed_phase
  embed_phase = app_target.new_copy_files_build_phase('Embed App Extensions')
  embed_phase.dst_subfolder_spec = '13' # PlugIns
  embed_phase.dst_path = ''
end

unless embed_phase.files_references.include?(widget_target.product_reference)
  build_file = embed_phase.add_file_reference(widget_target.product_reference)
  build_file.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
end

project.save
puts "Configured #{PROJECT_PATH} (App: #{BUNDLE_ID}, Widget: #{WIDGET_BUNDLE_ID}, App Group: #{APP_GROUP_ID})"
