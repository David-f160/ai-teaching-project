import React, { useState, useEffect } from 'react'
import { useStore } from '../store'

const ApiKeyManager = () => {
  const [apiKeys, setApiKeys] = useState({})
  const { userPreferences } = useStore()

  // Load saved keys from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('api_keys')
    if (saved) {
      setApiKeys(JSON.parse(saved))
    }
  }, [])

  // Save to localStorage whenever keys change
  useEffect(() => {
    localStorage.setItem('api_keys', JSON.stringify(apiKeys))
  }, [apiKeys])

  const [newKey, setNewKey] = useState('')
  const [newKeyName, setNewKeyName] = useState('')

  const addKey = () => {
    if (!newKey.trim() || !newKeyName.trim()) return
    setApiKeys(prev => ({
      ...prev,
      [newKeyName.trim()]: newKey.trim()
    }))
    setNewKey('')
    setNewKeyName('')
  }

  const removeKey = (keyName) => {
    setApiKeys(prev => {
      const { [keyName]: _, ...rest } = prev
      return rest
    })
  }

  return (
    <div className='min-h-screen bg-gray-100 p-6'>
      <div className='max-w-3xl mx-auto'>
        
        {/* Header */}
        <div className='bg-white rounded-2xl p-6 shadow-2xl mb-8 border-indigo-200'>
          <h1 className='text-2xl font-bold mb-4'>API Key Configuration</h1>
          <p className='text-gray-600 mb-6'>
            Add API keys for the AI services you want to use. You can add multiple keys
            for different models or providers.
          </p>
          
          {/* Add New Key Form */}
          <div className='space-y-4 mb-6'>
            <div>
              <label className='block text-sm font-medium text-gray-700 mb-2'>
                Key Name <span className='text-red-500'>*</span>
              </label>
              <input
                type='text'
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder='e.g., Claude Sonnet, GPT-4o'
                className='w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500'
                required
              />
            </div>
            
            <div>
              <label className='block text-sm font-medium text-gray-700 mb-2'>
                API Key <span className='text-red-500'>*</span>
              </label>
              <input
                type='password'
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder='sk-ant-... or similar'
                className='w-full px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500'
                required
              />
            </div>
            
            <button
              onClick={addKey}
              className='w-full bg-indigo-600 text-white py-3 rounded-xl hover:bg-indigo-700 transition-colors font-medium'
            >
              Add API Key
            </button>
          </div>
        </div>

        {/* Existing Keys Display */}
        <div>
          {Object.keys(apiKeys).length === 0 ? (
            <div className='bg-white rounded-2xl p-8 text-center'>
              <p className='text-gray-500'>No API keys configured yet.</p>
              <p className='text-sm text-gray-400 mt-2'>
                Add keys above to start using AI features
              </p>
            </div>
          ) : (
            <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'>
              {Object.entries(apiKeys).map(([keyName, keyValue]) => (
                <div
                  key={keyName}
                  className='bg-white rounded-xl p-5 shadow-sm border border-gray-200 flex items-center justify-between'
                >
                  <div className='flex items-center gap-3'>
                    <span className='text-lg font-medium'>{keyName}</span>
                    <span className='text-xs text-gray-400 capitalize'>
                      {keyValue.startsWith('sk-') ? 'API Key' : 'Custom'}
                    </span>
                  </div>
                  <button
                    onClick={() => removeKey(keyName)}
                    className='text-sm text-red-500 hover:underline'
                    aria-label={Remove  key}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Key count info */}
          {Object.keys(apiKeys).length > 0 && (
            <div className='mt-6 pt-6 border-t border-gray-200 text-xs text-gray-500'>
              <p>{Object.keys(apiKeys).length} API key{Object.keys(apiKeys).length > 1 ? 's' : ''} configured</p>
            </div>
          )}
        </div>

      </div>
    </div>
  )
}

export default ApiKeyManager
