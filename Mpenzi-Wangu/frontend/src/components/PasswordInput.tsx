import React, { useState } from 'react';
import {
  View,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';

// Password box with an eye button to show or hide what is typed.
export default function PasswordInput({
  inputStyle,
  containerStyle,
  iconColor = '#888',
  ...rest
}: TextInputProps & {
  inputStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  iconColor?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={[styles.wrap, containerStyle]}>
      <TextInput
        {...rest}
        secureTextEntry={!visible}
        style={[inputStyle, { paddingRight: 44, marginBottom: 0 }]}
      />
      <TouchableOpacity
        style={styles.eye}
        onPress={() => setVisible((v) => !v)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? (
          <EyeOff color={iconColor} size={18} />
        ) : (
          <Eye color={iconColor} size={18} />
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', position: 'relative', marginBottom: 12 },
  eye: {
    position: 'absolute',
    right: 2,
    top: 0,
    bottom: 0,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
});
