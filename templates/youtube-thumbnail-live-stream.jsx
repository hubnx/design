<Frame name="Live stream" w={1280} h={720} flex="col" p={56} gap={28} justify="center" bg="#1628AA">
  <Frame name="On air" w="fill" h="hug" flex="row" gap={44} items="center">
    <Frame name="Broadcast" w="hug" h="hug" flex="row" items="center" gap={16} px={26} py={10} rounded={18} bg="#FF465E">
      <Ellipse name="Signal" w={28} h={28} bg="#180E37" />
      <Text name="Format" font="Titillium Web" weight={900} size={56} lineHeight="110%" color="#180E37">LIVE</Text>
    </Frame>
    <Frame name="Soundcheck decoration?" w="fill" h="hug" flex="row" gap={8} items="center">
      {[16, 30, 56, 38, 82, 112, 60, 36, 48, 26, 18, 34, 58, 90, 44, 26, 50, 92, 124, 78, 56, 90, 62, 42, 22, 36, 50, 22, 40, 70, 94, 62, 30, 46, 24, 14].map(height => <Rectangle name="Beat" w="fill" h={height} rounded={999} bg="#68F4ED" />)}
    </Frame>
  </Frame>
  <Text name="Concert" w="fill" font="Poppins" weight={800} size={164} lineHeight="112%" letterSpacing="-2%" color="#FFFFFF">Rooftop Jazz</Text>
  <Text name="Artist and venue" w="fill" font="Poppins" weight={600} size={60} lineHeight="115%" letterSpacing="-1%" color="#68F4ED">Maya Ellis at the Larkspur Loft</Text>
  <Frame name="Schedule" w="fill" h="hug" flex="row" py={14} px={28} bg="#DFFBFF">
    <Text name="Date and time" w="fill" font="Titillium Web" weight={700} size={52} lineHeight="118%" color="#1628AA">Sat, Jan 9, 2027 · 8 PM ET</Text>
  </Frame>
</Frame>
